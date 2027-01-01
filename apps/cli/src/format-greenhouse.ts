import type { ItemCatalog } from '@r0cksolid/emerald-core';
import type {
  Footprint,
  GreenhouseLayout,
  PlacedPlant,
  SpecialRule,
  Surface,
} from '@r0cksolid/emerald-core/greenhouse';
import { textNamer } from './namer.ts';
import type { NameLookups } from './namer.ts';
import * as style from './style.ts';

/**
 * How to spawn a mutation, as the catalog answers it.
 *
 * @throws Error naming an id that is not a Greenhouse mutation.
 */
export function layoutFor(catalog: ItemCatalog, id: string): GreenhouseLayout {
  const answer = catalog.greenhouse.layoutFor(id);
  if (!answer) {
    throw new Error(`${id} is not a Greenhouse mutation.`);
  }
  return answer;
}

/** How each special rule brings its mutation about, said after the mutation's name. */
const RULES: Readonly<Record<SpecialRule, string>> = {
  emptyRing: 'spawns in a slot whose 8 surrounding slots are all empty.',
  everyPositiveEffect: 'spawns where every positive crop effect reaches it.',
  turtlelliniExplosion: 'comes from exploding a Turtlellini with a Blastberry.',
  jerryseedQuest: 'comes from growing the Jerryseed.',
};

/** A special rule as a sentence about the mutation, such as `Lonelily spawns in …`. */
export const ruleSentence = (name: string, rule: SpecialRule) =>
  `${name} ${RULES[rule]}`;

/** A surface as the legend says it, such as `on soul sand`. */
export const surfaceText = (surface: Surface) =>
  `on ${surface.replaceAll('_', ' ')}`;

/** A placed plant's identity, which no item id can share with Fire. */
const keyOf = ({ plant }: PlacedPlant) =>
  plant.kind === 'fire' ? 'fire' : `item:${plant.id}`;

/** Every slot a footprint covers, as `x,z`. */
const slotsOf = ({ x, z, size }: Footprint) =>
  Array.from(
    { length: size * size },
    (_, index) => `${x + (index % size)},${z + Math.floor(index / size)}`,
  );

/** What one letter of a layout's key stands for: a kind of 1x1 plant, or one large plant. */
const unitOf = (placed: PlacedPlant) =>
  placed.size === 1
    ? keyOf(placed)
    : `${keyOf(placed)}@${placed.x},${placed.z}`;

/** The whole numbers from `from` up to, but not including, `to`. */
const span = (from: number, to: number) =>
  Array.from({ length: to - from }, (_, index) => from + index);

/** One kind of plant in a layout's legend: the first of its placed plants, and its letters. */
export type PlantKind = {
  readonly placed: PlacedPlant;
  readonly symbols: readonly string[];
};

/**
 * A layout's key, as the CLI and the interactive mode both draw it. `grid` is its rows of
 * symbols, cropped to the occupied area: `*` for the target, a plant's letter for each
 * slot it covers, and `·` for an empty slot. `kinds` lists each kind of plant in the order
 * the layout first places it, with its letters. A letter stands for a kind of 1x1 plant, or for one
 * large plant, so two large neighbours of one kind still show where each stands.
 */
export function greenhouseKey({
  target,
  plants,
}: Extract<GreenhouseLayout, { kind: 'layout' }>): {
  readonly grid: readonly (readonly string[])[];
  readonly kinds: readonly PlantKind[];
} {
  const units = [...new Set(plants.map(unitOf))];
  const symbolOf = (placed: PlacedPlant) =>
    String.fromCharCode('A'.charCodeAt(0) + units.indexOf(unitOf(placed)));

  const symbols = new Map(slotsOf(target).map((slot) => [slot, '*']));
  for (const plant of plants) {
    for (const slot of slotsOf(plant)) {
      symbols.set(slot, symbolOf(plant));
    }
  }
  const footprints = [target, ...plants];
  const left = Math.min(...footprints.map(({ x }) => x));
  const right = Math.max(...footprints.map(({ x, size }) => x + size));
  const top = Math.min(...footprints.map(({ z }) => z));
  const bottom = Math.max(...footprints.map(({ z, size }) => z + size));
  const grid = span(top, bottom).map((z) =>
    span(left, right).map((x) => symbols.get(`${x},${z}`) ?? '·'),
  );

  const kinds = plants
    .filter(
      (plant, index) =>
        plants.findIndex((other) => keyOf(other) === keyOf(plant)) === index,
    )
    .map((placed) => ({
      placed,
      symbols: [
        ...new Set(
          plants
            .filter((other) => keyOf(other) === keyOf(placed))
            .map(symbolOf),
        ),
      ],
    }));
  return { grid, kinds };
}

/**
 * Formats a greenhouse answer for the terminal: the mutation's title, then its special
 * rule as a sentence, or its layout as a grid, a legend naming each plant and its surface,
 * and the input mutations, each with the command that shows its own layout. Items are
 * named as {@link textNamer} names them, a legend's plant like the title, by name then id.
 *
 * @param id - The mutation's id.
 * @param answer - The layout query's answer for it.
 * @param catalog - Where names come from.
 */
export function formatGreenhouse(
  id: string,
  answer: GreenhouseLayout,
  catalog: NameLookups,
): string {
  const { nameOf, named, titled } = textNamer(catalog);
  const title = titled(id);
  if (answer.kind === 'special') {
    return [title, '', ruleSentence(nameOf(id), answer.rule)].join('\n');
  }

  const { grid, kinds } = greenhouseKey(answer);
  const legend = kinds.map(({ placed, symbols }) => {
    const plant =
      placed.plant.kind === 'fire' ? 'Fire' : titled(placed.plant.id);
    return `  ${symbols.join(' ')}  ${plant} · ${surfaceText(placed.surface)}`;
  });
  const inputs = kinds.flatMap(({ placed: { plant, mutation } }) =>
    mutation && plant.kind === 'item'
      ? [`  ${named(plant.id)}  ${style.dim(`emerald greenhouse ${plant.id}`)}`]
      : [],
  );
  return [
    title,
    '',
    style.heading('Layout'),
    ...grid.map((row) => `  ${row.join(' ')}`),
    '',
    style.heading('Plants'),
    `  *  ${title} · ${surfaceText(answer.target.surface)}`,
    ...legend,
    ...(inputs.length > 0
      ? ['', style.heading('Input mutations'), ...inputs]
      : []),
  ].join('\n');
}
