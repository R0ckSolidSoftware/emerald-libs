// Potion brewing, which only the wiki states: its potion module gives each potion's
// ingredients by level, and a page of its own the Awkward Potion most of them start from.
import { Type } from 'typebox';
import type { Static } from 'typebox';
import { Value } from 'typebox/value';
import { completenessOf, toRoman } from '@r0cksolid/emerald-core';
import type { BrewRecipe, Item } from '@r0cksolid/emerald-core';
import { misfit } from './checked.ts';
import { readLuaTable } from './lua.ts';
import type { WikiReader } from './wiki.ts';

/** The wiki page that holds every potion, as a Lua module. */
const POTIONS_MODULE = 'Module:Potion/Data';

/** The base of most potions, which the module only names. Its page says how it is brewed. */
const AWKWARD_POTION = 'Awkward Potion';

/**
 * What the import reads of a potion. No other field is let in, so a renamed one can't
 * silently lose the potion's recipes. The fields of type `Unknown` hold how it is shown.
 */
const PotionSchema = Type.Object(
  {
    maxLevel: Type.Integer({ minimum: 1 }),
    /** NEU's id is usually `POTION_<id>;<level>`. */
    id: Type.Optional(Type.String()),
    /** Absent from a potion that no brewing makes. */
    ingredients: Type.Optional(
      Type.Object(
        {
          basePotion: Type.Optional(Type.String()),
          basePotionUsedForLevel: Type.Optional(Type.Boolean()),
        },
        {
          // An ingredient by the level it gives, and `<level>text` for a level no brewing makes.
          patternProperties: { '^[1-9][0-9]*(text)?$': Type.String() },
          additionalProperties: false,
        },
      ),
    ),
    color: Type.Unknown(),
    ttColor: Type.Unknown(),
    desc: Type.Optional(Type.Unknown()),
    basedesc: Type.Optional(Type.Unknown()),
    vars: Type.Optional(Type.Unknown()),
    rarity: Type.Optional(Type.Unknown()),
    duration: Type.Optional(Type.Unknown()),
    composite: Type.Optional(Type.Unknown()),
  },
  { additionalProperties: false },
);
const PotionsSchema = Type.Record(Type.String(), PotionSchema);
type Potion = Static<typeof PotionSchema>;

/** What raises a brewed potion by one, two or three levels: `offsetIngredients` in `Module:Potion`. */
const LEVEL_RAISERS = [
  'Glowstone Dust',
  'Enchanted Glowstone Dust',
  'Enchanted Glowstone',
] as const;

/** The bases that have no levels, by name. Two items are named "Water Bottle". */
const PLAIN_BASES: ReadonlyMap<string, string> = new Map([
  ['Awkward', 'POTION_AWKWARD'],
  ['Water Bottle', 'POTION'],
]);

/** The potions one ingredient brews at once: a full Brewing Stand. */
const STAND = 3;

/** A recipe of a full Brewing Stand, by item ids. */
const brewed = ({
  output,
  base,
  ingredient,
}: Readonly<Record<'output' | 'base' | 'ingredient', string>>): Omit<
  BrewRecipe,
  'id'
> => ({
  kind: 'brew',
  output,
  outputCount: STAND,
  completeness: completenessOf([]),
  costs: [
    { kind: 'item', id: base, count: STAND },
    { kind: 'item', id: ingredient, count: 1 },
  ],
});

/** What one brew takes, by name, without the word "Potion". */
type Brew = {
  readonly base: string;
  readonly baseLevel: number;
  readonly ingredient: string;
};

/**
 * Says how a potion is brewed at a level, by the rule of `Module:Potion`'s `findIngre`:
 *
 * 1. A level with a text, such as `['9text']`, is not brewed.
 * 2. The ingredient is that of the highest level at or below this one.
 * 3. `basePotionUsedForLevel` brews every level from the base potion at that same level.
 * 4. At the ingredient's own level, it goes into the base potion at level I, or into an
 *    Awkward Potion if none is named.
 * 5. One to three levels above it, the potion of the ingredient's level is raised by a
 *    glowstone. No glowstone raises it further, so a level above that is not brewed.
 */
function brewOf(
  name: string,
  ingredients: NonNullable<Potion['ingredients']>,
  level: number,
): Brew | undefined {
  const {
    basePotion = AWKWARD_POTION,
    basePotionUsedForLevel,
    ...rest
  } = ingredients;
  const byLevel: Readonly<Record<string, string>> = rest;
  if (byLevel[`${level}text`] !== undefined) {
    return undefined;
  }
  const from = Object.keys(byLevel)
    .map(Number)
    .filter((each) => each <= level)
    .reduce((a, b) => Math.max(a, b), 0);
  const ingredient = byLevel[from];
  if (ingredient === undefined) {
    return undefined;
  }
  const base = basePotion.replace(/ Potion$/, '');
  if (basePotionUsedForLevel) {
    return { base, baseLevel: level, ingredient };
  }
  if (from === level) {
    return { base, baseLevel: 1, ingredient };
  }
  const raiser = LEVEL_RAISERS[level - from - 1];
  return raiser && { base: name, baseLevel: from, ingredient: raiser };
}

/** The id of the one item among those a name fits, or throws naming it. */
function onlyItem(name: string, among: readonly Item[]): string {
  const [item, ...others] = among;
  if (!item || others.length > 0) {
    throw new Error(
      `The wiki's brewing names ${name}, which ${among.length} items are.`,
    );
  }
  return item.id;
}

/**
 * Reads what brews the Awkward Potion from its page's one sentence on it: `It is made by
 * adding [[Nether Wart]] to [[Water Bottle]]s.`
 *
 * @throws Error when the page has no such sentence, or several.
 */
function awkwardBrewOf(text: string): Omit<Brew, 'baseLevel'> {
  const [sentence, ...others] = text.matchAll(
    /^It is made by adding \[\[([^\]|]+)\]\] to \[\[([^\]|]+)\]\]s\.$/gm,
  );
  const [, ingredient, base] = sentence ?? [];
  if (ingredient === undefined || base === undefined || others.length > 0) {
    throw new Error(
      `The wiki page ${AWKWARD_POTION} doesn't say in the known wording what brews it.`,
    );
  }
  return { base, ingredient };
}

/**
 * Gives each potion the recipe that brews it, from the wiki's `Module:Potion/Data`, and the
 * Awkward Potion its own, from its page. One ingredient brews a full Brewing Stand, so a
 * recipe takes three base potions and gives three.
 *
 * @param items - Every item of the import.
 * @param wiki - Reads the module and the page.
 * @returns The recipes: the Awkward Potion's, then the module's in its order and by level.
 * @throws Error when the module holds anything but the known fields, when the page words the
 * brewing another way, or when either names a potion or ingredient that isn't exactly one
 * item, or a plain base NEU has no item for.
 */
export async function readBrewing(
  items: readonly Item[],
  wiki: WikiReader,
): Promise<Omit<BrewRecipe, 'id'>[]> {
  const [module, awkwardPage] = await wiki([
    [POTIONS_MODULE],
    [AWKWARD_POTION],
  ]);
  const potions = readLuaTable(module?.text ?? '');
  if (!Value.Check(PotionsSchema, potions)) {
    throw new Error(
      misfit(PotionsSchema, potions, `The wiki page ${POTIONS_MODULE}`),
    );
  }

  const ids = new Set(items.map(({ id }) => id));
  const named = (name: string) =>
    items.filter(({ displayName }) => displayName === name);
  const ingredientId = (name: string) => {
    const found = named(name);
    // Cactus is also a builder's block, which no potion takes.
    return onlyItem(
      name,
      found.length > 1
        ? found.filter(({ lore }) => lore.includes('Brewing Ingredient'))
        : found,
    );
  };
  const potionId = (name: string, level: number) => {
    const id = `POTION_${potions[name]?.id};${level}`;
    // NEU's id is another word for a few, such as True Resistance's TRUE_DEFENSE.
    const title = `${name} ${toRoman(level)} Potion`;
    return ids.has(id) ? id : onlyItem(title, named(title));
  };

  const baseId = (name: string, level: number) => {
    const plain = PLAIN_BASES.get(name);
    if (plain === undefined) {
      return potionId(name, level);
    }
    if (!ids.has(plain)) {
      throw new Error(
        `NEU has no item ${plain}, which the wiki's brewing calls ${name}.`,
      );
    }
    return plain;
  };

  const recipesOf = (
    name: string,
    { maxLevel, ingredients = {} }: Potion,
  ): Omit<BrewRecipe, 'id'>[] =>
    Array.from({ length: maxLevel }, (_, index) => index + 1).flatMap(
      (level) => {
        const brew = brewOf(name, ingredients, level);
        if (!brew) {
          return [];
        }
        return [
          brewed({
            output: potionId(name, level),
            base: baseId(brew.base, brew.baseLevel),
            ingredient: ingredientId(brew.ingredient),
          }),
        ];
      },
    );

  const awkward = awkwardBrewOf(awkwardPage?.text ?? '');
  return [
    brewed({
      output: baseId('Awkward', 1),
      base: baseId(awkward.base, 1),
      ingredient: ingredientId(awkward.ingredient),
    }),
    ...Object.entries(potions).flatMap(([name, potion]) =>
      recipesOf(name, potion),
    ),
  ];
}
