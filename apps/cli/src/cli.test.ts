import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { format } from 'node:util';
import {
  greenhouseLayout,
  itemPlan,
  itemWays,
  slayerGoal,
} from '@r0cksolid/emerald-core';
import { loadItemCatalog } from '@r0cksolid/emerald-core/loader';
import { afterAll, describe, expect, it, vi } from 'vitest';
import manifest from '../package.json' with { type: 'json' };
import { fusionOptionLines } from './format-ways.ts';
import { run as runEmerald } from './run.ts';

const main = fileURLToPath(new URL('./main.ts', import.meta.url));
const fixture = fileURLToPath(
  new URL('../../../packages/core/testing/snapshot/', import.meta.url),
);

// Settings live in a directory of the suite's own, never the machine's.
const temporary = mkdtempSync(join(tmpdir(), 'emerald-cli-'));
const unused = join(temporary, 'unused');
afterAll(() => rmSync(temporary, { recursive: true, force: true }));

/**
 * Runs `emerald` in-process with settings in `settings`, capturing what it prints. Starting
 * a process per case costs about half a second, so only the cases about the process itself,
 * such as colour on a real stream, use {@link spawned}.
 */
async function emeraldIn(settings: string, args: readonly string[]) {
  vi.stubEnv('XDG_CONFIG_HOME', settings);
  // The colour switches come from each test, never from the machine running the suite.
  vi.stubEnv('FORCE_COLOR', undefined);
  vi.stubEnv('NO_COLOR', undefined);
  let stdout = '';
  let stderr = '';
  const log = vi.spyOn(console, 'log').mockImplementation((...parts) => {
    stdout += `${format(...parts)}\n`;
  });
  const error = vi.spyOn(console, 'error').mockImplementation((...parts) => {
    stderr += `${format(...parts)}\n`;
  });
  try {
    return { status: await runEmerald(args), stdout, stderr };
  } finally {
    log.mockRestore();
    error.mockRestore();
    vi.unstubAllEnvs();
  }
}

/** Runs `emerald` in-process with the suite's empty settings. */
const emerald = (...args: string[]) => emeraldIn(unused, args);

/**
 * Runs the real `emerald` command as a process, as a user would, with the suite's empty
 * settings and no colour switches but those in `extra`.
 */
const spawned = (args: readonly string[], extra: NodeJS.ProcessEnv = {}) => {
  const { FORCE_COLOR: _force, NO_COLOR: _none, ...machine } = process.env;
  return spawnSync(process.execPath, [main, ...args], {
    encoding: 'utf8',
    env: { ...machine, XDG_CONFIG_HOME: unused, ...extra },
  });
};

describe('emerald ways', () => {
  it('prints the query answer exactly with --json', async () => {
    const catalog = await loadItemCatalog(fixture, null);
    const run = await emerald(
      'ways',
      '--json',
      '--snapshot',
      fixture,
      'REFINED_DIAMOND',
    );

    expect(run.status).toBe(0);
    expect(JSON.parse(run.stdout)).toEqual(
      itemWays(catalog, 'REFINED_DIAMOND'),
    );
  });

  it('names each group and station with its ways and their tags', async () => {
    const run = await emerald('ways', '--snapshot', fixture, 'TIGER;4');

    expect(run.status).toBe(0);
    expect(run.stdout).toContain('Buy › NPC shops and trades');
    expect(run.stdout).toContain('Make › Kat');
    expect(run.stdout).toMatch(/Tiger · Epic.*\[upgrade\]/);
    // Each hunting method is a way of its own.
    expect(
      (
        await emerald(
          'ways',
          '--snapshot',
          fixture,
          'ATTRIBUTE_SHARD_FORTUNATE_FARMER;1',
        )
      ).stdout,
    ).toContain('\n  Lasso\n  Charm · Fly\n');
  });

  it('titles an item by its shown name, such as a book by its enchantment', async () => {
    const title = async (command: string) =>
      (
        await emerald(command, '--snapshot', fixture, 'LIFE_STEAL;3')
      ).stdout.split('\n')[0];

    expect(await title('ways')).toBe('Life Steal III  LIFE_STEAL;3');
    expect(await title('plan')).toBe('Life Steal III  LIFE_STEAL;3');
  });

  it("prints an NPC's offer without a cost as free, in its ways and its plan", async () => {
    expect((await emerald('ways', 'SPARE_WOOD_PICKAXE')).stdout).toContain(
      '  Mining Merchant · Hub: free\n',
    );
    expect((await emerald('plan', 'SPARE_WOOD_PICKAXE')).stdout).toContain(
      '1. Buy 1 Spare Wooden Pickaxe from Mining Merchant ← free',
    );
  });

  it('prints an incomplete offer without a known cost as incomplete, not free', async () => {
    const directory = join(temporary, 'costless');
    cpSync(fixture, directory, { recursive: true });
    const path = join(directory, 'snapshot.json');
    const snapshot = JSON.parse(readFileSync(path, 'utf8'));
    const offer = snapshot.recipes.find(
      ({ id }: { id: string }) => id === 'DIAMONITE:npc:0',
    );
    offer.costs = [];
    offer.completeness.issues = [{ kind: 'missing-cost' }];
    writeFileSync(path, JSON.stringify(snapshot));

    const run = await emerald('ways', '--snapshot', directory, 'DIAMONITE');
    expect(run.stdout).toMatch(/^ {2}Mine Merchant[^:]*: incomplete$/m);
  });

  it('writes one coin as one, in the ways and the plan', async () => {
    expect((await emerald('ways', 'STICK')).stdout).toContain(
      '  Mining Merchant · Hub: 1 coin\n',
    );
    const plan = (await emerald('plan', 'STICK')).stdout;
    expect(plan).toContain('1 coin · 1 step');
    expect(plan).toContain('from Mining Merchant ← 1 coin\n');
  });

  it('names the items in its costs, and prints a way that reads like another once', async () => {
    expect((await emerald('ways', 'ENCHANTED_LAPIS_LAZULI')).stdout).toContain(
      '  160 × Lapis Lazuli · Requires: Lapis Lazuli II\n',
    );
    // ANGLER_BELT is sold by two Fishing Merchants for the same price.
    for (const id of ['ANGLER_BELT', 'ENDER_PEARL']) {
      const lines = (await emerald('ways', id)).stdout
        .split('\n')
        .filter(Boolean);
      expect(lines).toEqual([...new Set(lines)]);
    }
  });

  it('prints a listed source as its name under its heading, tags included', async () => {
    const run = await emerald('ways', 'ULTIMATE_CHIMERA;2');

    expect(run.status).toBe(0);
    expect(run.stdout).toContain(
      'Activities › Mob drops\n  Mythological Event [needs Mythological Ritual]\n',
    );
    // A gate the source's own name states says nothing more.
    expect((await emerald('ways', 'SUGAR_RUSH;2')).stdout).toContain(
      'Activities › Mob drops\n  Spooky Festival\n',
    );
    // --json states the kind the text leaves to its heading.
    const ways = JSON.parse(
      (await emerald('ways', '--json', 'SMITE;7')).stdout,
    );
    expect(ways).toContainEqual(
      expect.objectContaining({
        method: 'dungeons',
        evidence: 'listed',
        record: { kind: 'listed', name: 'Catacombs' },
      }),
    );
  });

  it("says a drop's odds are unknown when its count can be zero", async () => {
    const run = await emerald('ways', 'ENCHANTED_SPIDER_EYE');

    expect(run.status).toBe(0);
    expect(run.stdout).toContain(
      "  Arachne Lv 87 · Spider's Den: odds unknown, ×0–2\n",
    );
    // Broodmother's drop of it is a plain 100%; only Arachne's read 100% in the data.
    expect(run.stdout).not.toMatch(/Arachne .*100%/);
  });

  it("says a drop's odds are unknown when the data gives no chance", async () => {
    const run = await emerald('ways', 'MUTED_BARK');

    expect(run.status).toBe(0);
    expect(run.stdout).toContain(
      '  Barking Wolf Lv 2 · Rift: odds unknown, ×1\n',
    );
  });

  it("tells apart two mobs of one name by the level after a drop's mob, then names its island", async () => {
    const run = await emerald('ways', 'BLAZE_ROD');

    expect(run.status).toBe(0);
    expect(run.stdout).toContain('  Blaze Lv 27 · Crystal Hollows: 100%, ×2\n');
    expect(run.stdout).toContain('  Blaze Lv 140 · Crimson Isle: 100%, ×1\n');
  });

  it("names a drop's mob without a level when the data has none for it", async () => {
    const run = await emerald('ways', 'CRYPT_DREADLORD_SWORD');

    expect(run.status).toBe(0);
    expect(run.stdout).toContain('  Crypt Dreadlord · Dungeon: 2.5%, ×1');
  });

  it("names the island after an NPC offer's seller and a hunt's mob", async () => {
    const offer = await emerald('ways', 'ATTRIBUTE_SHARD_BATTLE_TRACKER;1');
    const hunt = await emerald('ways', 'ATTRIBUTE_SHARD_QUEEN_TRACKER;1');

    expect(offer.stdout).toContain(
      '  Sanger · Torrhus Canyon: 500,000 coins\n',
    );
    expect(hunt.stdout).toContain(
      '  Ant Lv 32 · Torrhus Canyon: Charm · Ant\n',
    );
  });

  it('prints nothing in place of the island of a seller or mob the data places nowhere', async () => {
    const drop = await emerald('ways', 'JERRY_BOX_BLUE');
    const offer = await emerald('ways', 'JUNGLE_KEY');

    expect(drop.stdout).toContain('  Blue Jerry Lv 27: 100%, ×1\n');
    expect(offer.stdout).toContain('  Odawa: 100 × Sludge Juice\n');
  });

  it('colours text only where colour can show', async () => {
    const escape = String.fromCharCode(27);
    const piped = await emerald('ways', '--snapshot', fixture, 'TIGER;4');
    expect(piped.stdout).not.toContain(escape);

    // FORCE_COLOR stands in for a terminal, as Node's styleText honours it.
    const coloured = spawned(['ways', '--snapshot', fixture, 'TIGER;4'], {
      FORCE_COLOR: '1',
    });
    expect(coloured.stdout).toContain(escape);
    // JSON is never styled, even where colour could show.
    const json = spawned(['ways', '--json', '--snapshot', fixture, 'TIGER;4'], {
      FORCE_COLOR: '1',
    });
    expect(json.stdout).not.toContain(escape);
    // The words are the same, only styled.
    expect(
      coloured.stdout.replaceAll(new RegExp(`${escape}\\[[0-9;]*m`, 'g'), ''),
    ).toBe(piped.stdout);
  });

  it('names an unknown id and exits with code 1', async () => {
    const run = await emerald('ways', '--snapshot', fixture, 'NO_SUCH_ITEM');

    expect(run.status).toBe(1);
    expect(run.stderr).toContain('NO_SUCH_ITEM');
    expect(
      await emerald('ways', '--json', '--snapshot', fixture, 'NO_SUCH_ITEM'),
    ).toMatchObject({ status: 1, stdout: '' });
  });

  it('reports a snapshot it cannot load in one line, without a stack trace', async () => {
    const run = await emerald(
      'ways',
      '--snapshot',
      `${fixture}missing`,
      'TIGER;4',
    );

    expect(run.status).toBe(1);
    expect(run.stderr).toMatch(/^emerald ways: .*missing/);
    expect(run.stderr).not.toContain('    at ');
  });
});

describe('naming an item', () => {
  const title = (run: { stdout: string }) => run.stdout.split('\n')[0];

  it('takes an id in any case, a name, or a family and a variant word', async () => {
    expect(title(await emerald('ways', 'hyperion'))).toContain('HYPERION');
    expect(
      title(await emerald('ways', 'aspect', 'of', 'the', 'end')),
    ).toContain('ASPECT_OF_THE_END');
    expect(title(await emerald('ways', 'sharp', '7'))).toContain('SHARPNESS;7');
    for (const levels of ['roman', 'number']) {
      for (const name of ['sharpness vii', 'sharpness 7']) {
        expect(
          title(await emerald('ways', '--levels', levels, name)),
        ).toContain('SHARPNESS;7');
      }
    }
  });

  it("takes a shown name before another item's id written in other case", async () => {
    // Carrots, the crop, has the id CARROT; the item shown as "Carrot" is CARROT_ITEM.
    expect(title(await emerald('ways', 'carrot'))).toBe('Carrot  CARROT_ITEM');
    expect(title(await emerald('ways', 'CARROT'))).toBe('Carrots  CARROT');
  });

  it('takes a pet as the commands print it, though other items share its bare name', async () => {
    // A family search for `wolf epic` also finds Grandma Wolf.
    expect(title(await emerald('ways', 'wolf', '·', 'epic'))).toBe(
      'Wolf · Epic  WOLF;3',
    );
    // The mob BAT_MONSTER is Uncommon too, but only a pet prints its rarity.
    expect(title(await emerald('ways', 'Bat · Uncommon'))).toBe(
      'Bat · Uncommon  BAT;1',
    );
  });

  it('takes a name an item shares with its starred version as the unstarred one', async () => {
    expect(title(await emerald('ways', 'adaptive belt'))).toBe(
      'Adaptive Belt  ADAPTIVE_BELT',
    );
    expect(
      title(await emerald('ways', 'Adaptive Belt  STARRED_ADAPTIVE_BELT')),
    ).toBe('Adaptive Belt  STARRED_ADAPTIVE_BELT');
  });

  it('takes a shared name followed by its id, as the commands print it', async () => {
    expect(title(await emerald('ways', 'Adaptive Belt  ADAPTIVE_BELT'))).toBe(
      'Adaptive Belt  ADAPTIVE_BELT',
    );
    // The id must belong to the name before it.
    expect((await emerald('ways', 'Hyperion  ADAPTIVE_BELT')).status).toBe(1);
  });

  it('prints the same JSON for a name as for its id', async () => {
    const named = await emerald('ways', '--json', 'aspect of the end');

    expect(named.status).toBe(0);
    expect(named.stdout).toBe(
      (await emerald('ways', '--json', 'ASPECT_OF_THE_END')).stdout,
    );
  });

  it('lists the items a shared name or several targets match, and exits 1', async () => {
    const bat = await emerald('ways', 'bat');
    const lines = bat.stderr.trimEnd().split('\n');

    expect(bat.status).toBe(1);
    expect(lines[0]).toBe('emerald ways: "bat" names 8 items:');
    expect(lines.slice(1, 6)).toEqual(
      Array.from({ length: 5 }, () => expect.stringMatching(/^ {2}Bat {2}/)),
    );
    expect(lines.slice(6)).toEqual(['  +3 more']);

    const fire = await emerald('ways', 'fire', '2');
    expect(fire.status).toBe(1);
    expect(fire.stderr).toContain('  Fire Aspect II  FIRE_ASPECT;2\n');
    expect(fire.stderr).toContain('  Fire Protection II  FIRE_PROTECTION;2\n');
  });

  it('suggests, but never picks, a near miss or a bare prefix', async () => {
    const typo = await emerald('ways', 'terminater');

    expect(typo.status).toBe(1);
    expect(typo.stderr).toMatch(
      /^emerald ways: no item is named "terminater"\. Did you mean:\n {2}Terminator {2}TERMINATOR\n/,
    );
    expect(await emerald('ways', 'termin')).toMatchObject({
      status: 1,
      stdout: '',
    });
  });

  it('shows the argument by what it names, and takes a mutation by name', async () => {
    for (const command of ['ways', 'plan']) {
      expect((await emerald(command, '--help')).stdout).toContain(
        `Usage: emerald ${command} <item>...`,
      );
    }
    expect((await emerald('greenhouse', '--help')).stdout).toContain(
      'Usage: emerald greenhouse <mutation>...',
    );
    expect(title(await emerald('greenhouse', 'magic', 'jellybean'))).toContain(
      'MAGIC_JELLYBEAN',
    );
  });
});

describe('emerald plan', () => {
  it('prints the plan query answer exactly with --json', async () => {
    const catalog = await loadItemCatalog(fixture, null);
    const run = await emerald(
      'plan',
      '--json',
      '--snapshot',
      fixture,
      'TIGER;4',
    );

    expect(run.status).toBe(0);
    const plan = JSON.parse(run.stdout);
    expect(plan).toEqual(itemPlan(catalog, 'TIGER;4'));
    expect(plan.steps.map((step: { item: string }) => step.item)).toEqual([
      'TIGER;0',
      'TIGER;1',
      'TIGER;2',
      'TIGER;3',
      'TIGER;4',
    ]);
  });

  it('plans for --count, and rejects a count below one before loading', async () => {
    const run = await emerald(
      'plan',
      '--json',
      '--count',
      '3',
      '--snapshot',
      fixture,
      'REFINED_DIAMOND',
    );
    expect(JSON.parse(run.stdout).steps).toMatchObject([
      { item: 'ENCHANTED_DIAMOND_BLOCK', count: 6 },
      { item: 'REFINED_DIAMOND', count: 3 },
    ]);

    const zero = await emerald(
      'plan',
      '--count',
      '0',
      '--snapshot',
      `${fixture}missing`,
      'REFINED_DIAMOND',
    );
    expect(zero.status).toBe(2);
    expect(zero.stderr).toMatch(/^emerald plan: --count/);
  });

  it('leads with a summary, then Needs, Gather and Steps, leaving out an empty one', async () => {
    const headings = (stdout: string) =>
      stdout.split('\n').filter((line) => /^[A-Z][a-z]+$/.test(line));
    const tiger = await emerald('plan', '--snapshot', fixture, 'TIGER;4');
    const diamond = await emerald(
      'plan',
      '--snapshot',
      fixture,
      'REFINED_DIAMOND',
    );

    expect(tiger.status).toBe(0);
    expect(tiger.stdout.split('\n').slice(0, 2)).toEqual([
      'Tiger · Legendary  TIGER;4',
      '15,000,000 coins · 22d station time · 5 steps · 2 materials  (base values)',
    ]);
    // No step of Tiger's has a requirement, and Refined Diamond's steps stop at no material.
    expect(headings(tiger.stdout)).toEqual(['Gather', 'Steps']);
    expect(headings(diamond.stdout)).toEqual(['Needs', 'Steps']);
    expect(diamond.stdout).toContain('Needs\n  HotM 2\n');
    // No fixture plan has both Needs and Gather, so the committed snapshot pins their order.
    const terminator = await emerald('plan', 'terminator');
    expect(headings(terminator.stdout)).toEqual(['Needs', 'Gather', 'Steps']);
    // A material is named, and a collection item reads as its skill and its seller.
    expect(tiger.stdout).toContain(
      '    128  Raw Chicken            Gathering: Farming · or buy for 640 coins from Farm Merchant\n',
    );
    expect(tiger.stdout).toContain(
      '  1,024  Enchanted Raw Chicken  no known way\n',
    );
    expect(tiger.stdout).not.toContain('RAW_CHICKEN');
    expect(tiger.stdout).toMatch(
      /^ {2}1\. Buy 1 Tiger · Common from Oringo ← 128 Raw Chicken, 10,000 coins$/m,
    );
  });

  it('adds the forge time after the station time with --slots, only for a plan that forges', async () => {
    const summary = async (...args: string[]) =>
      (await emerald('plan', '--snapshot', fixture, ...args)).stdout.split(
        '\n',
      )[1];

    expect(
      await summary(
        'DIAMONITE',
        '--slots',
        '7',
        '--quick-forge',
        '20',
        '--cole',
      ),
    ).toBe(
      '50,000 coins · 1h station time, 32m forge time (7 slots, −47.5%) · 1 step · 1 material  (base values)',
    );
    expect(await summary('DIAMONITE')).toBe(
      '50,000 coins · 1h station time · 1 step · 1 material  (base values)',
    );
    expect(await summary('TIGER;4', '--slots', '7')).toBe(
      await summary('TIGER;4'),
    );
  });

  it('rejects the forge flags without --slots, out of range, or with --json', async () => {
    const usage = async (...args: string[]) => {
      const run = await emerald(
        'plan',
        '--snapshot',
        fixture,
        'DIAMONITE',
        ...args,
      );
      expect(run.status).toBe(2);
      return run.stderr.split('\n')[0];
    };

    expect(await usage('--cole')).toBe('emerald plan: --cole needs --slots.');
    expect(await usage('--slots', '9')).toBe(
      'emerald plan: --slots must be a whole number from 2 to 7, not "9".',
    );
    expect(await usage('--json', '--slots', '7')).toMatch(
      /^emerald plan: --slots.* apply to text output; .*forgeTime/,
    );
  });

  it('rejects a forge flag without --slots before loading the snapshot', async () => {
    const run = await emerald(
      'plan',
      '--snapshot',
      `${fixture}missing`,
      'DIAMONITE',
      '--cole',
    );

    expect(run.status).toBe(2);
    expect(run.stderr.split('\n')[0]).toBe(
      'emerald plan: --cole needs --slots.',
    );
  });

  it('names the pair a fuse step fuses, prints runs only when they differ from the count, and its other pairs under it', async () => {
    const one = await emerald(
      'plan',
      '--snapshot',
      fixture,
      'ATTRIBUTE_SHARD_NATURE_ELEMENTAL;1',
    );
    // A run of this pair gives 2, so 4 take 2 runs.
    const four = await emerald(
      'plan',
      '--count',
      '4',
      '--snapshot',
      fixture,
      'ATTRIBUTE_SHARD_NATURE_ELEMENTAL;1',
    );

    expect(one.status).toBe(0);
    expect(one.stdout).toContain(
      '  1. Fuse 1 Grove Shard ← 5 Fly Shard + 5 Earthworm Shard\n',
    );
    const others = [
      '     or 5 × Fly Shard + 5 × Rat Shard → 2 · each costs 5 guaranteed shards',
      '     or 5 × Fly Shard + 5 × Packrat Shard → 2 · each costs 27.5 guaranteed shards',
    ];
    expect(four.stdout).toContain(
      [
        '  1. Fuse 4 Grove Shard (2 runs) ← 10 Fly Shard + 10 Earthworm Shard',
        ...others,
      ].join('\n'),
    );
    expect(one.stdout).not.toContain('planned');

    // The core gives this plan's Crow Shard, bought with a coupon, fusion options too.
    const fig = await emerald('plan', 'ATTRIBUTE_SHARD_FIG_SHARPENING;1');
    const crow = fig.stdout
      .split('\n')
      .findIndex((line) => /\. Buy 1 Crow Shard from Agatha/.test(line));
    expect(crow).toBeGreaterThan(-1);
    expect(fig.stdout.split('\n')[crow + 1]).not.toMatch(/^\s+or /);
  });

  it("summarises a dropped material's first way by its mobs, without their levels or islands", async () => {
    const run = await emerald('plan', 'terminator');

    expect(run.status).toBe(0);
    const pearl = run.stdout
      .split('\n')
      .find((line) => / Ender Pearl {2}/.test(line));
    expect(pearl).toMatch(/ {2}Mob drops: Enderman, [^,]+ \+\d+ more$/);
    expect(pearl).not.toMatch(/Lv |The End/);
  });

  it('names each cost tier a fusion option uses, chance first, to one decimal', () => {
    const option = {
      inputs: [
        { id: 'A', amount: 2 },
        { id: 'B', amount: 5 },
      ],
      outputCount: 1,
      cost: { chance: 2.25, paid: 1, guaranteed: 10 / 3 },
      planned: false,
    } as const;
    expect(
      fusionOptionLines([option], (id) => id).map(({ text }) => text),
    ).toEqual([
      '2 × A + 5 × B → 1 · each costs 2.3 chance + 1 paid + 3.3 guaranteed shards',
    ]);
  });

  it('marks the planned fusion option wherever it is listed', () => {
    const option = (id: string, planned: boolean) =>
      ({
        inputs: [
          { id, amount: 2 },
          { id, amount: 2 },
        ],
        outputCount: 1,
        cost: { chance: 0, paid: 0, guaranteed: 4 },
        planned,
      }) as const;
    expect(
      fusionOptionLines(
        [option('A', false), option('B', true)],
        (id) => id,
      ).map(({ text }) => text),
    ).toEqual([
      '2 × A + 2 × A → 1 · each costs 4 guaranteed shards',
      '2 × B + 2 × B → 1 · each costs 4 guaranteed shards · planned',
    ]);
  });

  it('names an unknown id and exits with code 1', async () => {
    const run = await emerald('plan', '--snapshot', fixture, 'NO_SUCH_ITEM');

    expect(run.status).toBe(1);
    expect(run.stderr).toContain('NO_SUCH_ITEM');
  });
});

describe('emerald greenhouse', () => {
  it('prints the layout query answer exactly with --json', async () => {
    const catalog = await loadItemCatalog(fixture, null);
    const run = await emerald(
      'greenhouse',
      '--json',
      '--snapshot',
      fixture,
      'CINDERSHADE',
    );

    expect(run.status).toBe(0);
    expect(JSON.parse(run.stdout)).toEqual(
      greenhouseLayout(catalog, 'CINDERSHADE'),
    );
  });

  it('draws a 1x1 layout with a legend of plants and surfaces, then its input mutations', async () => {
    const run = await emerald('greenhouse', '--snapshot', fixture, 'DUSKBLOOM');

    expect(run.status).toBe(0);
    expect(run.stdout).toBe(
      [
        'Duskbloom  DUSKBLOOM',
        '',
        'Layout',
        '  A A B',
        '  B * C',
        '  C D D',
        '',
        'Plants',
        '  *  Duskbloom  DUSKBLOOM · on farmland',
        '  A  Moonflower  MOONFLOWER · on farmland',
        '  B  Shadevine  SHADEVINE · on farmland',
        '  C  Sunflower  DOUBLE_PLANT · on farmland',
        '  D  Dustgrain  DUSTGRAIN · on farmland',
        '',
        'Input mutations',
        '  Shadevine  emerald greenhouse SHADEVINE',
        '  Dustgrain  emerald greenhouse DUSTGRAIN',
        '',
      ].join('\n'),
    );
  });

  it('draws a large plant on every slot it covers, and names Fire', async () => {
    const noctilume = await emerald(
      'greenhouse',
      '--snapshot',
      fixture,
      'NOCTILUME',
    );

    expect(noctilume.status).toBe(0);
    expect(noctilume.stdout).toContain(
      ['  A A A A', '  A * * A', '  B * * B', '  B B B B'].join('\n'),
    );
    expect(
      (await emerald('greenhouse', '--snapshot', fixture, 'ASHWREATH')).stdout,
    ).toContain('  B  Fire · on netherrack');
  });

  it('states the rule of a special mutation', async () => {
    const run = await emerald('greenhouse', '--snapshot', fixture, 'LONELILY');

    expect(run).toMatchObject({
      status: 0,
      stdout:
        'Lonelily  LONELILY\n\nLonelily spawns in a slot whose 8 surrounding slots are all empty.\n',
    });
  });

  it('says an item is not a mutation, and exits with code 1', async () => {
    const run = await emerald('greenhouse', '--snapshot', fixture, 'WHEAT');

    expect(run).toMatchObject({ status: 1, stdout: '' });
    expect(run.stderr).toMatch(
      /^emerald greenhouse: WHEAT is not a Greenhouse mutation/,
    );
  });
});

describe('emerald slayer', () => {
  it("prints the slayer goal query's answer exactly with --json, to the level after the XP's by default", async () => {
    const catalog = await loadItemCatalog(fixture, null);
    const run = await emerald(
      'slayer',
      '--json',
      '--snapshot',
      fixture,
      'zombie',
      '--xp',
      '12000',
    );

    expect(run.status).toBe(0);
    expect(JSON.parse(run.stdout)).toEqual(
      slayerGoal(catalog, 'zombie', { xp: 12_000, level: 6 }),
    );
  });

  it("takes the boss's name, and prints a row per tier from the XP given", async () => {
    const run = await emerald(
      'slayer',
      '--snapshot',
      fixture,
      'Revenant',
      'horror',
      '--xp',
      '100',
      '--level',
      '4',
    );

    expect(run).toMatchObject({
      status: 0,
      stdout: [
        'Revenant Horror  zombie',
        '900 XP to Zombie Slayer 4, from 100 XP (Zombie Slayer 2)',
        '',
        '  Tier 1   5 XP  180 bosses  360,000 coins',
        '  Tier 2  25 XP   36 bosses  270,000 coins',
        '',
      ].join('\n'),
    });
  });

  it('counts from the start of a level given with --from, and prints only the tier --tier names', async () => {
    const run = await emerald(
      'slayer',
      '--snapshot',
      fixture,
      'zombie',
      '--from',
      '6',
      '--tier',
      '2',
    );

    expect(run).toMatchObject({
      status: 0,
      stdout: [
        'Revenant Horror  zombie',
        '80,000 XP to Zombie Slayer 7, from 20,000 XP (Zombie Slayer 6)',
        '',
        '  Tier 2  25 XP  3,200 bosses  24,000,000 coins',
        '',
      ].join('\n'),
    });
  });

  it('aims for the highest level once it is reached', async () => {
    const run = await emerald(
      'slayer',
      '--snapshot',
      fixture,
      'zombie',
      '--from',
      '9',
    );

    expect(run).toMatchObject({
      status: 0,
      stdout:
        'Revenant Horror  zombie\n1,000,000 XP (Zombie Slayer 9) already reaches Zombie Slayer 9.\n',
    });
  });

  it('lists the slayers for a name that is none, and exits with code 1', async () => {
    const run = await emerald('slayer', '--snapshot', fixture, 'rev');

    expect(run).toMatchObject({
      status: 1,
      stderr:
        'emerald slayer: no slayer is named "rev". The slayers are:\n  Revenant Horror  zombie\n',
    });
  });

  it.each([
    [
      ['--level', '10'],
      '--level must be at most 9 for Revenant Horror, not 10.',
    ],
    [['--from', '10'], '--from must be at most 9 for Revenant Horror, not 10.'],
    [['--tier', '3'], '--tier must be at most 2 for Revenant Horror, not 3.'],
    [
      ['--from', '6', '--xp', '12000'],
      '--from and --xp both say where to start; give one.',
    ],
    [
      ['--tier', '2', '--json'],
      '--tier applies to text output; the JSON answer lists every tier.',
    ],
  ])('rejects %j as a usage error', async (options, message) => {
    const run = await emerald(
      'slayer',
      '--snapshot',
      fixture,
      'zombie',
      ...options,
    );

    expect(run.status).toBe(2);
    expect(run.stderr.split('\n')[0]).toBe(`emerald slayer: ${message}`);
  });
});

describe('emerald xp', () => {
  it('counts from the start of a level given with --from to --level', async () => {
    const run = await emerald(
      'xp',
      'catacombs',
      '--from',
      '32',
      '--level',
      '40',
    );

    expect(run).toMatchObject({
      status: 0,
      stdout:
        '46,000,000 XP to Catacombs 40, from 5,559,640 XP (Catacombs 32)\n',
    });
  });

  it("starts from the XP given, and prints the level goal query's answer with --json", async () => {
    const args = ['xp', 'catacombs', '--xp', '12345678', '--level', '40'];

    expect((await emerald(...args)).stdout).toBe(
      '39,213,962 XP to Catacombs 40, from 12,345,678 XP (Catacombs 34)\n',
    );
    expect(JSON.parse((await emerald(...args, '--json')).stdout)).toEqual({
      xp: 12_345_678,
      level: 40,
      xpNeeded: 39_213_962,
      start: { level: 34, xpIntoLevel: 2_386_038, xpForNextLevel: 3_300_000 },
    });
  });

  it('says when the level is already reached', async () => {
    const run = await emerald(
      'xp',
      'catacombs',
      '--from',
      '40',
      '--level',
      '32',
    );

    expect(run.stdout).toBe(
      '51,559,640 XP (Catacombs 40) already reaches Catacombs 32.\n',
    );
  });

  it('aims for the next level without --level', async () => {
    expect((await emerald('xp', 'catacombs', '--xp', '12345678')).stdout).toBe(
      '913,962 XP to Catacombs 35, from 12,345,678 XP (Catacombs 34)\n',
    );
  });

  it('takes a dungeon class, which levels on the Catacombs curve', async () => {
    const run = await emerald('xp', 'Healer', '--from', '34');

    expect(run.stdout).toBe(
      '3,300,000 XP to Healer 35, from 9,959,640 XP (Healer 34)\n',
    );
  });

  it('takes --xp with commas between groups of three, as emerald slayer does, and no others', async () => {
    const grouped = await emerald('xp', 'catacombs', '--xp', '12,345,678');
    const slayer = await emerald('slayer', 'zombie', '--xp', '12,000');
    const misplaced = await emerald('xp', 'catacombs', '--xp', '1,00');

    expect(grouped.stdout).toContain('from 12,345,678 XP (Catacombs 34)');
    expect(slayer.stdout).toContain('from 12,000 XP (Zombie Slayer 5)');
    expect(misplaced.status).toBe(2);
    expect(misplaced.stderr.split('\n')[0]).toBe(
      'emerald xp: --xp must be a whole number of at least 0, not "1,00".',
    );
  });

  it('refuses --from with --xp as a usage error', async () => {
    const run = await emerald('xp', 'catacombs', '--from', '1', '--xp', '5');

    expect(run.status).toBe(2);
    expect(run.stderr.split('\n')[0]).toBe(
      'emerald xp: --from and --xp both say where to start; give one.',
    );
  });

  it('names a curve it has no data for as a usage error, before loading', async () => {
    const run = await emerald(
      'xp',
      'farming',
      '--snapshot',
      `${fixture}missing`,
    );

    expect(run.status).toBe(2);
    expect(run.stderr).toMatch(/^emerald xp: .*catacombs/);
  });
});

describe('emerald', () => {
  /** The command lines under a help text's `Examples:` heading. */
  const examplesIn = (help: string) =>
    help
      .split('\n\n')
      .filter((block) => block.startsWith('Examples:\n'))
      .flatMap((block) => block.split('\n').slice(1))
      .map((line) => line.trim());
  const COMMAND_NAMES = [
    'search',
    'ways',
    'plan',
    'greenhouse',
    'slayer',
    'xp',
    'config',
  ];

  it("lists its commands, then each command's first example, then the exit codes", async () => {
    const run = await emerald('--help');

    expect(run.status).toBe(0);
    expect(run.stdout).toMatch(/ways\s+Print every way to get an item/);
    expect(run.stdout).toMatch(
      /greenhouse\s+Print the layout that spawns a Greenhouse mutation/,
    );
    const examples = examplesIn(run.stdout);
    expect(examples.map((line) => line.split(' ')[1])).toEqual(COMMAND_NAMES);
    expect(examples).toContain('emerald plan terminator');
    expect(examples).toContain('emerald ways sharp 7');
    expect(run.stdout.indexOf('Commands:')).toBeLessThan(
      run.stdout.indexOf('Examples:'),
    );
    expect(run.stdout).toMatch(/Exit codes:(\n {2}[0-2] .*)+\n$/);
  });

  it("prints the package's version with --version, which --help lists", async () => {
    expect(await emerald('--version')).toEqual({
      status: 0,
      stdout: `${manifest.version}\n`,
      stderr: '',
    });
    expect((await emerald('--help')).stdout).toContain('--version');
  });

  it("lists a command's examples, options and exit codes with --help", async () => {
    const run = await emerald('plan', '--help');

    expect(run.status).toBe(0);
    expect(run.stdout).toMatch(
      /^Usage: emerald plan <item>\.\.\. \[options\]\n\nExamples:\n {2}emerald plan terminator\n/,
    );
    for (const option of ['--json', '--snapshot <dir>', '--help']) {
      expect(run.stdout).toContain(option);
    }
    expect(run.stdout).toContain('Exit codes:');
  });

  it('runs every example its help prints, each exiting 0', async () => {
    // One at a time, as each run captures the console.
    const helps: string[] = [];
    for (const command of [[], ...COMMAND_NAMES.map((name) => [name])]) {
      helps.push((await emerald(...command, '--help')).stdout);
    }
    const examples = [...new Set(helps.flatMap(examplesIn))];
    // A command's own help adds the examples after its first.
    expect(examples).toContain('emerald plan refined diamond --count 2');
    // An example may save a setting, so they run in a directory of their own.
    const settings = mkdtempSync(join(temporary, 'examples-'));
    for (const example of examples) {
      const [, ...args] = example.split(' ');
      const run = await emeraldIn(settings, args);
      expect({ example, status: run.status, stderr: run.stderr }).toEqual({
        example,
        status: 0,
        stderr: '',
      });
    }
  });

  // A real process, as its stdin and stdout decide whether a terminal is there.
  it('prints usage and exits 2 when run bare without a terminal', () => {
    const run = spawned([]);

    expect(run.status).toBe(2);
    expect(run.stdout).toBe('');
    expect(run.stderr).toContain('Usage: emerald <command>');
  });

  it('rejects an unknown option as a usage error', async () => {
    const run = await emerald('ways', '--frob', 'TIGER;4');

    expect(run.status).toBe(2);
    expect(run.stderr).toMatch(/^emerald ways: .*--frob/);
    expect(run.stderr).toContain('emerald ways --help');
  });

  // A package manager sets INIT_CWD for the scripts it runs, so an emerald inside a
  // script inherits the directory the outer command was typed in.
  it('resolves a relative --snapshot from the current directory, not INIT_CWD', async () => {
    vi.stubEnv('INIT_CWD', temporary);
    const run = await emerald(
      'ways',
      '--snapshot',
      relative(process.cwd(), fixture),
      'TIGER;4',
    );

    expect(run.status).toBe(0);
    expect(run.stdout).toContain('TIGER;4');
  });
});

describe('emerald search', () => {
  it('prints the search page exactly with --json', async () => {
    const catalog = await loadItemCatalog(fixture, null);
    const run = await emerald(
      'search',
      '--json',
      '--snapshot',
      fixture,
      'diamond',
    );

    expect(run.status).toBe(0);
    expect(JSON.parse(run.stdout)).toEqual(catalog.search('diamond', 25, 0));
    expect(
      JSON.parse(
        (
          await emerald(
            'search',
            '--json',
            '--limit',
            '1',
            '--offset',
            '1',
            '--snapshot',
            fixture,
            'diamond',
          )
        ).stdout,
      ),
    ).toEqual(catalog.search('diamond', 1, 1));
  });

  it("prints a family row's members, each by an id emerald ways takes", async () => {
    const run = await emerald('search', '--snapshot', fixture, 'tiger');

    expect(run.status).toBe(0);
    expect(run.stdout).toMatch(/^Tiger\b.*pet/m);
    for (const tier of [0, 1, 2, 3, 4]) {
      expect(run.stdout).toMatch(new RegExp(`^ +Tiger  TIGER;${tier}`, 'm'));
    }
  });

  it('joins several words into one query, marking the member it names', async () => {
    expect(
      (await emerald('search', '--snapshot', fixture, 'refined', 'diamond'))
        .stdout,
    ).toMatch(/^Refined Diamond  REFINED_DIAMOND$/m);
    expect(
      (await emerald('search', '--snapshot', fixture, 'leg', 'tiger')).stdout,
    ).toMatch(/^> Tiger  TIGER;4/m);
    expect((await emerald('search', 'hyperion')).stdout).toMatch(
      /^Hyperion  HYPERION$/m,
    );
  });

  it('says which offset shows the rows after a full page', async () => {
    const run = await emerald(
      'search',
      '--limit',
      '1',
      '--snapshot',
      fixture,
      'diamond',
    );

    expect(run.stdout.trimEnd().split('\n')).toHaveLength(2);
    expect(run.stdout).toMatch(/^more: --offset 1$/m);
  });

  it('prints nothing for no matches and exits 0', async () => {
    const run = await emerald('search', '--snapshot', fixture, 'zzqqxx');

    expect(run.status).toBe(0);
    expect(run.stdout).toBe('');
  });

  it('rejects a bad --limit before loading anything', async () => {
    // Too many digits to hold exactly is as bad as no digits.
    for (const limit of ['abc', '9'.repeat(20)]) {
      const run = await emerald(
        'search',
        '--limit',
        limit,
        '--snapshot',
        `${fixture}missing`,
        'tiger',
      );

      expect(run.status).toBe(2);
      expect(run.stderr).toMatch(
        limit === 'abc'
          ? /^emerald search: --limit must be a whole number/
          : /^emerald search: --limit must be at most/,
      );
    }
    expect((await emerald('search', '--help')).stdout).toMatch(
      /--limit <n>.*default: 25/,
    );
  });
});

describe('level style', () => {
  const config = join(temporary, 'config');
  const inConfig = (...args: string[]) => emeraldIn(config, args);
  const title = (run: { stdout: string }) => run.stdout.split('\n')[0];
  const ways = ['ways', '--snapshot', fixture, 'LIFE_STEAL;3'];

  it('saves a style, which commands then use unless --levels pins one', async () => {
    expect((await inConfig('config', 'levels')).stdout).toBe('roman\n');
    expect(title(await inConfig(...ways))).toContain('Life Steal III');

    expect((await inConfig('config', 'levels', 'number')).status).toBe(0);
    // These runs share one process, so check the file: the style must outlive the process.
    expect(
      JSON.parse(
        readFileSync(join(config, 'emerald', 'settings.json'), 'utf8'),
      ),
    ).toMatchObject({ levels: 'number' });
    expect((await inConfig('config', 'levels')).stdout).toBe('number\n');
    expect(title(await inConfig(...ways))).toContain('Life Steal 3');
    expect(title(await inConfig(...ways, '--levels', 'roman'))).toContain(
      'Life Steal III',
    );
  });

  it('writes numbers for one command, and rejects an unknown style', async () => {
    expect(title(await emerald(...ways, '--levels', 'number'))).toContain(
      'Life Steal 3',
    );

    const flag = await emerald(...ways, '--levels', 'binary');
    expect(flag.status).toBe(2);
    expect(flag.stderr).toMatch(/--levels must be roman or number/);
    const saved = await emerald('config', 'levels', 'binary');
    expect(saved.status).toBe(2);
    expect(saved.stderr).toMatch(/levels must be roman or number/);
  });

  it('reads a settings file saved with a byte order mark', async () => {
    const marked = join(temporary, 'marked');
    mkdirSync(join(marked, 'emerald'), { recursive: true });
    writeFileSync(
      join(marked, 'emerald', 'settings.json'),
      '\uFEFF{"levels":"number"}',
    );
    const run = await emeraldIn(marked, ['config', 'levels']);

    expect(run.stdout).toBe('number\n');
  });

  // The XDG spec calls a relative path invalid, and following one would read the
  // settings of whatever directory the command runs in.
  it('ignores a relative XDG_CONFIG_HOME', async () => {
    const run = await emeraldIn('relative', ['config', '--help']);

    expect(run.stdout).toMatch(/Settings file: /);
    expect(run.stdout).not.toMatch(/Settings file: relative/);
  });

  it('names a corrupt settings file, which --levels gets past and saving replaces', async () => {
    const corrupt = join(temporary, 'corrupt');
    const path = join(corrupt, 'emerald', 'settings.json');
    mkdirSync(join(corrupt, 'emerald'), { recursive: true });
    writeFileSync(path, '{ not json');
    const run = (...args: string[]) => emeraldIn(corrupt, args);

    const failed = await run(...ways);
    expect(failed.status).toBe(1);
    expect(failed.stderr.trim().split('\n')).toHaveLength(1);
    expect(failed.stderr).toContain(path);
    expect((await run(...ways, '--levels', 'number')).status).toBe(0);

    expect((await run('config', 'levels', 'number')).status).toBe(0);
    expect(title(await run(...ways))).toContain('Life Steal 3');
  });
});
