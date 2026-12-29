import { Type } from 'typebox';
import type { Static } from 'typebox';
import { Value } from 'typebox/value';
import {
  SHARD_CATEGORIES,
  SHARD_RARITIES,
  SKILL_TABS,
  ShardRecordSchema,
} from '@r0cksolid/emerald-core';
import type {
  ShardRecord,
  ShardRequirement,
  ShardToken,
} from '@r0cksolid/emerald-core';
import { misfit, readJson } from './checked.ts';
import { rarityName, stripColors } from './formatting.ts';

// Only the fields the importer reads are checked; SkyShards' fusion results, origins and
// pair lists follow a rule the game disproved and are never read.

/** SkyShards' Attribute Menu text: each shard's title and its lines as rich-text segments. */
const DescSchema = Type.Record(
  Type.String(),
  Type.Object({
    title: Type.String(),
    how_to_hunt: Type.Array(
      Type.Array(
        Type.Object({
          t: Type.String(),
          obfuscated: Type.Optional(Type.Boolean()),
        }),
      ),
    ),
  }),
);
/** Where the menu text lives in a SkyShards checkout. */
const DESC_FILE = 'src/desc.json';

/** SkyShards' fusion facts. `name` is read only to resolve recipe tokens. */
const PropertiesSchema = Type.Record(
  Type.String(),
  Type.Object({
    name: Type.String({ minLength: 1 }),
    category: Type.String(),
    family: Type.Array(Type.String()),
    fuse_amount: Type.Number(),
    synthesized: Type.Boolean(),
    chameleon: Type.Boolean(),
    recipe_type: Type.Union([Type.Null(), Type.Literal('GENERIC_PLUS')]),
    input1: Type.String(),
    input2: Type.String(),
  }),
);
type Properties = Static<typeof PropertiesSchema>[string];
/** Where the fusion facts live in a SkyShards checkout. */
const PROPERTIES_FILE = 'public/fusion-properties.json';

/** SkyShards' fusion data, read only for each shard's skill tab. */
const DataSchema = Type.Object({
  shards: Type.Record(Type.String(), Type.Object({ type: Type.String() })),
});
/** Where the fusion data lives in a SkyShards checkout. */
const DATA_FILE = 'public/fusion-data.json';

/** NEU's shard constants, read only for each shard code's item id and ability name. */
const NeuSchema = Type.Object({
  attributes: Type.Array(
    Type.Object({
      shardId: Type.String(),
      internalName: Type.String(),
      abilityName: Type.String(),
    }),
  ),
});
/** Where the shard constants live in a NEU checkout. */
const NEU_FILE = 'constants/attribute_shards.json';

/**
 * Menu titles SkyShards gets wrong, by shard code: the title it gives, and the right one.
 * A correction applies only while SkyShards still gives the wrong title, so a fix upstream
 * retires it. SkyBlock 0.28 renamed the Garden's Copper to Brass, which NEU follows.
 */
const TITLE_CORRECTIONS = new Map([
  ['R43', { wrong: 'Visitor Copper', right: 'Visitor Brass' }],
]);

/** A shard code: the rarity's letter, then the number. */
const CODE = /^([CUREL])([1-9][0-9]*)$/;
/** A recipe token that names a shard by its SkyShards `name`, such as "Bunbun Shard". */
const SHARD_TOKEN = / Shard$/;

/**
 * Fails when one value appears twice, because a lookup keyed on it would keep only one.
 *
 * @param values - The values that must be unique.
 * @param describe - Says what a repeated value is, for the error.
 */
function requireUnique(
  values: readonly string[],
  describe: (value: string) => string,
) {
  const seen = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) {
      throw new Error(`${describe(value)} appears twice.`);
    }
    seen.add(value);
  }
}

/**
 * A menu line as plain text: obfuscated segments dropped, control characters removed as
 * they are from NEU's text, and the leading "- " stripped.
 */
const plainLine = (segments: readonly { t: string; obfuscated?: boolean }[]) =>
  stripColors(
    segments
      .filter(({ obfuscated }) => !obfuscated)
      .map(({ t }) => t)
      .join(''),
  )
    .trim()
    .replace(/^- /, '');

const isFusingLine = (line: string) => line.startsWith('Fusing');

/**
 * Reads the shard records from a SkyShards checkout and NEU's shard constants.
 *
 * @remarks
 * Rarity and number come from the code. A recipe expression is all `&` or all `|` over
 * tokens; a token is tried as a shard name, a rarity (with `+` for "or higher"), a
 * category, a skill tab and a family, in that order, so "Combat" is the category. An
 * empty expression accepts any shard. The checks guard against SkyShards and NEU drifting
 * apart, because both are app files rather than a published dataset.
 *
 * @param skyshardsDirectory - The SkyShards checkout.
 * @param neuDirectory - The NEU checkout.
 * @param itemIds - Every item id the import holds. Every shard must have its item, because
 * the fusion engine's results depend on the whole set of shards.
 * @returns The records, lowest rarity first, then lower number.
 * @throws Error when a file is missing or misshapen. Otherwise the error names the shard,
 * when the files hold different codes, a name, code or item id appears twice, a title,
 * once {@link TITLE_CORRECTIONS} corrects it, differs from NEU's ability name, a shard's
 * item is not in the import, a record does not fit the model, a recipe mixes `&` and `|`
 * or has a token that resolves to nothing, a recipe and the "Fusing" lines disagree, or a
 * recipe type is set without a recipe.
 */
export async function readShards(
  skyshardsDirectory: string,
  neuDirectory: string,
  itemIds: ReadonlySet<string>,
): Promise<ShardRecord[]> {
  const desc = await readJson(skyshardsDirectory, DESC_FILE, DescSchema);
  const properties = await readJson(
    skyshardsDirectory,
    PROPERTIES_FILE,
    PropertiesSchema,
  );
  const data = await readJson(skyshardsDirectory, DATA_FILE, DataSchema);
  const neu = await readJson(neuDirectory, NEU_FILE, NeuSchema);

  requireUnique(
    Object.values(properties).map(({ name }) => name),
    (name) => `The shard name "${name}" in ${PROPERTIES_FILE}`,
  );
  requireUnique(
    neu.attributes.map(({ shardId }) => shardId),
    (code) => `Shard ${code} in ${NEU_FILE}`,
  );
  requireUnique(
    neu.attributes.map(({ internalName }) => internalName),
    (id) => `The item id ${id} in ${NEU_FILE}`,
  );
  const descByCode = new Map(Object.entries(desc));
  const tabByCode = new Map(
    Object.entries(data.shards).map(([code, { type }]) => [code, type]),
  );
  const neuByCode = new Map(
    neu.attributes.map((shard) => [shard.shardId, shard]),
  );
  const codesByFile = new Map([
    [PROPERTIES_FILE, new Set(Object.keys(properties))],
    [DESC_FILE, new Set(descByCode.keys())],
    [DATA_FILE, new Set(tabByCode.keys())],
    [NEU_FILE, new Set(neuByCode.keys())],
  ]);
  for (const code of new Set(
    [...codesByFile.values()].flatMap((codes) => [...codes]),
  )) {
    const missing = [...codesByFile]
      .filter(([, codes]) => !codes.has(code))
      .map(([file]) => file);
    if (missing.length > 0) {
      throw new Error(`Shard ${code} is missing from ${missing.join(', ')}.`);
    }
  }
  const codeByName = new Map(
    Object.entries(properties).map(([code, { name }]) => [name, code]),
  );
  const families = new Set(
    Object.values(properties).flatMap(({ family }) => family),
  );

  /** Resolves one recipe token, or answers `undefined` when it names nothing. */
  function tokenOf(text: string): ShardToken | undefined {
    if (SHARD_TOKEN.test(text)) {
      const code = codeByName.get(text.replace(SHARD_TOKEN, ''));
      const id = code && neuByCode.get(code)?.internalName;
      return id ? { kind: 'shard', id } : undefined;
    }
    const orHigher = text.endsWith('+');
    const rarity = SHARD_RARITIES.find(
      (candidate) => rarityName(candidate) === text.replace(/\+$/, ''),
    );
    if (rarity) {
      return { kind: orHigher ? 'rarityOrHigher' : 'rarity', rarity };
    }
    const category = SHARD_CATEGORIES.find((candidate) => candidate === text);
    if (category) {
      return { kind: 'category', category };
    }
    const skillTab = SKILL_TABS.find((candidate) => candidate === text);
    if (skillTab) {
      return { kind: 'skillTab', skillTab };
    }
    if (families.has(text)) {
      return { kind: 'family', family: text };
    }
    return undefined;
  }

  /** Turns one recipe expression into the requirement it puts on an input. */
  function requirementOf(expression: string, label: string): ShardRequirement {
    if (expression === '') {
      return { join: 'and', tokens: [] };
    }
    if (expression.includes('&') && expression.includes('|')) {
      throw new Error(`${label} mixes & and | in the recipe "${expression}".`);
    }
    return {
      join: expression.includes('|') ? 'or' : 'and',
      tokens: expression.split(/[&|]/).map((text) => {
        const token = tokenOf(text);
        if (!token) {
          throw new Error(
            `${label} has the recipe token "${text}", which names no shard, rarity, category, skill tab or family.`,
          );
        }
        return token;
      }),
    };
  }

  /** Builds and checks the record of one code. */
  function recordOf(code: string, shard: Properties): ShardRecord {
    const label = `Shard ${code} (${shard.name})`;
    const [, letter, number] = CODE.exec(code) ?? [];
    const menu = descByCode.get(code);
    const fromNeu = neuByCode.get(code);
    const correction = TITLE_CORRECTIONS.get(code);
    const title =
      correction !== undefined && menu?.title === correction.wrong
        ? correction.right
        : menu?.title;
    if (title !== fromNeu?.abilityName) {
      throw new Error(
        `${label} has the title "${title}", but NEU names its ability "${fromNeu?.abilityName}".`,
      );
    }
    if (fromNeu && !itemIds.has(fromNeu.internalName)) {
      throw new Error(
        `${label} has the item id ${fromNeu.internalName}, which no item file holds.`,
      );
    }
    const lines = menu?.how_to_hunt.map(plainLine) ?? [];
    const hasRecipe = shard.input1 !== '' || shard.input2 !== '';
    if (hasRecipe !== lines.some(isFusingLine)) {
      throw new Error(
        hasRecipe
          ? `${label} has a recipe but no "Fusing" line.`
          : `${label} has a "Fusing" line but no recipe.`,
      );
    }
    // The record keeps the flag inside its recipe, so without one it has nowhere to go.
    if (shard.recipe_type && !hasRecipe) {
      throw new Error(
        `${label} has the recipe type ${shard.recipe_type} but no recipe.`,
      );
    }
    const candidate = {
      id: fromNeu?.internalName,
      code,
      rarity: SHARD_RARITIES.find((rarity) => rarity[0] === letter),
      number: Number(number),
      category: shard.category,
      families: shard.family,
      skillTab: tabByCode.get(code),
      inputAmount: shard.fuse_amount,
      synthesizable: shard.synthesized,
      chameleonable: shard.chameleon,
      ...(hasRecipe && {
        recipe: {
          inputs: [
            requirementOf(shard.input1, label),
            requirementOf(shard.input2, label),
          ],
          genericPlus: shard.recipe_type === 'GENERIC_PLUS',
        },
      }),
      huntingLines: lines.filter((line) => !isFusingLine(line)),
      fusingLines: lines.filter(isFusingLine),
    };
    if (Value.Check(ShardRecordSchema, candidate)) {
      return candidate;
    }
    throw new Error(misfit(ShardRecordSchema, candidate, label));
  }

  return Object.entries(properties)
    .map(([code, shard]) => recordOf(code, shard))
    .toSorted(
      (a, b) =>
        SHARD_RARITIES.indexOf(a.rarity) - SHARD_RARITIES.indexOf(b.rarity) ||
        a.number - b.number,
    );
}
