// Potion brewing, which only the wiki's potion module states: each potion's ingredients by
// level.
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
    basePotion = 'Awkward Potion',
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

/**
 * Gives each potion the recipe that brews it, from the wiki's `Module:Potion/Data`. One
 * ingredient brews a full Brewing Stand, so a recipe takes three base potions and gives
 * three.
 *
 * @param items - Every item of the import.
 * @param wiki - Reads the module.
 * @returns The recipes, in the module's order, then by level.
 * @throws Error when the module holds anything but the known fields, or a potion or
 * ingredient that isn't exactly one item.
 */
export async function readBrewing(
  items: readonly Item[],
  wiki: WikiReader,
): Promise<Omit<BrewRecipe, 'id'>[]> {
  const [page] = await wiki([[POTIONS_MODULE]]);
  const potions = readLuaTable(page?.text ?? '');
  if (!Value.Check(PotionsSchema, potions)) {
    throw new Error(
      misfit(PotionsSchema, potions, `The wiki page ${POTIONS_MODULE}`),
    );
  }

  const ids = new Set(items.map(({ id }) => id));
  const named = (name: string) =>
    items.filter(({ displayName }) => displayName === name);
  const onlyItem = (name: string, among: readonly Item[]): string => {
    const [item, ...others] = among;
    if (!item || others.length > 0) {
      throw new Error(
        `The wiki page ${POTIONS_MODULE} names ${name}, which ${among.length} items are.`,
      );
    }
    return item.id;
  };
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
        const base =
          PLAIN_BASES.get(brew.base) ?? potionId(brew.base, brew.baseLevel);
        const ingredient = ingredientId(brew.ingredient);
        return [
          {
            kind: 'brew',
            output: potionId(name, level),
            outputCount: STAND,
            completeness: completenessOf([]),
            costs: [
              { kind: 'item', id: base, count: STAND },
              { kind: 'item', id: ingredient, count: 1 },
            ],
          },
        ];
      },
    );

  return Object.entries(potions).flatMap(([name, potion]) =>
    recipesOf(name, potion),
  );
}
