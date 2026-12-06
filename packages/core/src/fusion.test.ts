import { describe, expect, it } from 'vitest';
import { SHARDS } from '../testing/shards.ts';
import { createFusion } from './fusion.ts';
import type { FusionOutput } from './fusion.ts';
import type {
  ShardRarity,
  ShardRecipe,
  ShardRecord,
  ShardRequirement,
} from './shard.ts';

const { fuse, originsOf, fusionsInto } = createFusion(Object.values(SHARDS));
const special = (shard: ShardRecord): FusionOutput => ({
  shard,
  kind: 'special',
  count: 2,
});
const id = (shard: ShardRecord): FusionOutput => ({
  shard,
  kind: 'id',
  count: 1,
});
const chameleon = (shard: ShardRecord): FusionOutput => ({
  shard,
  kind: 'chameleon',
  count: 1,
});

const s = SHARDS;

// Each pair was put through the Fusion Machine on 2026-10-18; outputs are in its order.
describe('fuse', () => {
  it.each<[string, ShardRecord, ShardRecord, FusionOutput[]]>([
    // ID results step to the next valid shard of the same rarity and category, not +3.
    ['Revenant ×2', s.revenant, s.revenant, [id(s.folf)]],
    ['Folf ×2', s.folf, s.folf, [id(s.skeletor)]],
    ['Chocobun ×2', s.chocobun, s.chocobun, [id(s.firefox)]],
    // Packrat meets Earthworm's Mining requirement through its skill tab.
    [
      'Fly + Packrat',
      s.fly,
      s.packrat,
      [special(s.earthworm), special(s.grove), id(s.rat)],
    ],
    // Same category and rarity: the higher-numbered input's result, whatever the slot.
    ['Fly + Grove', s.fly, s.grove, [id(s.mudworm)]],
    ['Grove + Fly', s.grove, s.fly, [id(s.mudworm)]],
    // Two ID results of one rarity: lower number first.
    ['Grove + Mist', s.grove, s.mist, [id(s.phanpyre), id(s.cod)]],
    // Two Specials of one rarity: lower number first.
    [
      'Flash + Crow',
      s.flash,
      s.crow,
      [special(s.harpy), special(s.borealOwl), id(s.howlingSpirit)],
    ],
    // GENERIC_PLUS Specials come after every other Special, even a lower-rarity one.
    [
      'Phanpyre + Sylvan',
      s.phanpyre,
      s.sylvan,
      [special(s.grove), special(s.dreadwing), id(s.beaconmite)],
    ],
    [
      'Woodlouse ×2',
      s.woodlouse,
      s.woodlouse,
      [special(s.maggot), id(s.packrat)],
    ],
    // Moltenfish has a Special recipe and Shinyfish is not synthesizable, so both are stepped over.
    ['Taurus ×2', s.taurus, s.taurus, [id(s.lordJawbus)]],
    // Doomspiral, Macaw and Shinyfish are not Chameleon-able.
    ['Chameleon + Moltenfish', s.chameleon, s.moltenfish, []],
    // Missing numbers roll into the next rarity with a counter: C50 gives U1, C51 gives U2.
    [
      'Chocobun + Chameleon',
      s.chocobun,
      s.chameleon,
      [chameleon(s.foxtrot), chameleon(s.bramble), chameleon(s.tide)],
    ],
    // Chameleon itself is next in line, but an input is never offered.
    [
      'Tenebris + Chameleon',
      s.tenebris,
      s.chameleon,
      [chameleon(s.blizzard), chameleon(s.tempest)],
    ],
  ])('%s', (_, a, b, outputs) => {
    expect(fuse(a, b)).toEqual(outputs);
  });

  it('lets an empty requirement accept any shard', () => {
    expect(fuse(s.powerDragon, s.grove)).toContainEqual(special(s.apexDragon));
  });
});

describe('originsOf', () => {
  it("lists a shard's ID origin with its self-pair", () => {
    expect(originsOf(s.folf.id)?.idOrigins).toContainEqual({
      origin: s.revenant,
      partner: s.revenant,
    });
  });

  it('confirms ID origins only by ID results, never by Chameleon fusions', () => {
    const pairs = Object.values(SHARDS).flatMap(
      (shard) => originsOf(shard.id)?.idOrigins ?? [],
    );
    expect(
      pairs.filter(
        ({ origin, partner }) =>
          origin === s.chameleon || partner === s.chameleon,
      ),
    ).toEqual([]);
  });

  it('lists a Chameleon origin of a shard ID fusion cannot make', () => {
    expect(originsOf(s.powerDragon.id)?.chameleonOrigins).toContainEqual({
      origin: s.hellwisp,
      partner: s.chameleon,
    });
  });

  it('gives a shard only its record when nothing fuses into it', () => {
    expect(originsOf(s.grove.id)).toEqual({
      shard: s.grove,
      idOrigins: [],
      chameleonOrigins: [],
    });
  });

  it('answers nothing for an id that is no shard', () => {
    expect(originsOf('DIAMOND')).toBeUndefined();
  });

  // Made-up Forest records, so each case depends on no other shard.
  const madeUp = (
    rarity: ShardRarity,
    number: number,
    overrides: Partial<ShardRecord> = {},
  ): ShardRecord => ({
    id: `MADE_UP_${rarity}_${number}`,
    code: `${rarity[0]}${number}`,
    rarity,
    number,
    category: 'Forest',
    families: [],
    skillTab: 'Global',
    inputAmount: 5,
    synthesizable: true,
    chameleonable: true,
    huntingLines: [],
    fusingLines: [],
    ...overrides,
  });
  const origin = madeUp('COMMON', 1);
  const target = madeUp('COMMON', 2);
  /** A Special recipe whose first input is `origin` and whose second is `second`. */
  const fromOrigin = (second: ShardRequirement): ShardRecipe => ({
    inputs: [
      { join: 'and', tokens: [{ kind: 'shard', id: origin.id }] },
      second,
    ],
    genericPlus: false,
  });

  it('confirms an ID origin with another pair when Specials crowd out its self-pair', () => {
    // `origin` × 2 meets three Rare Specials, which fill every output.
    const recipe = fromOrigin({
      join: 'and',
      tokens: [{ kind: 'shard', id: origin.id }],
    });
    const specials = [1, 2, 3].map((number) =>
      madeUp('RARE', number, { recipe }),
    );
    const partner = madeUp('COMMON', 3, { category: 'Water' });
    const fusion = createFusion([origin, target, partner, ...specials]);

    expect(fusion.originsOf(target.id)?.idOrigins).toEqual([
      { origin, partner },
    ]);
  });

  it('leaves out an ID origin no pair confirms', () => {
    // `origin` with any shard meets four Rare Specials; a Special partner is an input, so three still fill every output.
    const recipe = fromOrigin({ join: 'and', tokens: [] });
    const specials = [1, 2, 3, 4].map((number) =>
      madeUp('RARE', number, { recipe }),
    );
    const fusion = createFusion([origin, target, ...specials]);

    expect(fusion.originsOf(target.id)?.idOrigins).toEqual([]);
  });
});

describe('fusionsInto', () => {
  it('lists a Special pair with its count of 2', () => {
    expect(fusionsInto(s.harpy.id)).toContainEqual({
      inputs: [s.flash, s.crow],
      kind: 'special',
      count: 2,
    });
  });

  it('lists a Chameleon pair with its count of 1', () => {
    expect(fusionsInto(s.foxtrot.id)).toContainEqual({
      inputs: [s.chocobun, s.chameleon],
      kind: 'chameleon',
      count: 1,
    });
  });

  it('lists an ID self-pair with its count of 1', () => {
    expect(fusionsInto(s.folf.id)).toContainEqual({
      inputs: [s.revenant, s.revenant],
      kind: 'id',
      count: 1,
    });
  });

  it('lists each pair once, and only pairs the machine offers the shard for', () => {
    for (const target of Object.values(SHARDS)) {
      const fusions = fusionsInto(target.id);
      // Sorted, so a pair listed in both orders counts as a repeat.
      const pairs = fusions.map(({ inputs }) =>
        inputs
          .map(({ id }) => id)
          .toSorted()
          .join(' '),
      );
      expect(new Set(pairs).size).toBe(pairs.length);
      for (const { inputs, kind, count } of fusions) {
        expect(fuse(...inputs)).toContainEqual({ shard: target, kind, count });
      }
    }
  });

  // `fusionsInto` fuses each unordered pair once, which is complete only while this holds.
  it('offers a pair the same outputs whichever slot holds which input', () => {
    const shards = Object.values(SHARDS);
    for (const a of shards) {
      for (const b of shards) {
        expect(fuse(a, b)).toEqual(fuse(b, a));
      }
    }
  });

  it('answers no pairs for a shard nothing fuses into, or an id that is no shard', () => {
    expect(fusionsInto(s.revenant.id)).toEqual([]);
    expect(fusionsInto('DIAMOND')).toEqual([]);
  });
});
