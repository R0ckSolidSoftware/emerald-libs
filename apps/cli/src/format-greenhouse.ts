import type {
  Footprint,
  GreenhouseLayout,
  Item,
  PlacedPlant,
  SpecialRule,
  Surface,
} from '@r0cksolid/emerald-core';
import * as style from './style.ts';

/** How each special rule brings its mutation about, said after the mutation's name. */
const RULES: Readonly<Record<SpecialRule, string>> = {
  emptyRing: 'spawns in a slot whose 8 surrounding slots are all empty.',
  everyPositiveEffect: 'spawns where every positive crop effect reaches it.',
  turtlelliniExplosion: 'comes from exploding a Turtlellini with a Blastberry.',
  jerryseedQuest: 'comes from growing the Jerryseed.',
};

const surfaceText = (surface: Surface) => `on ${surface.replaceAll('_', ' ')}`;

/** A placed plant's identity, which no item id can share with Fire. */
const keyOf = ({ plant }: PlacedPlant) =>
  plant.kind === 'fire' ? 'fire' : `item:${plant.id}`;

/** Every slot a footprint covers, as `x,z`. */
const slotsOf = ({ x, z, size }: Footprint) =>
  Array.from(
    { length: size * size },
    (_, index) => `${x + (index % size)},${z + Math.floor(index / size)}`,
  );

/**
 * The layout as rows of symbols, cropped to the occupied area: `*` for the target, the
 * plant's symbol for each slot a plant covers, and `·` for an empty slot.
 */
function gridLines(
  target: Footprint,
  plants: readonly PlacedPlant[],
  symbolOf: (plant: PlacedPlant) => string,
): string[] {
  const symbols = new Map(slotsOf(target).map((slot) => [slot, '*']));
  for (const plant of plants)
    for (const slot of slotsOf(plant)) symbols.set(slot, symbolOf(plant));
  const footprints = [target, ...plants];
  const left = Math.min(...footprints.map(({ x }) => x));
  const right = Math.max(...footprints.map(({ x, size }) => x + size));
  const top = Math.min(...footprints.map(({ z }) => z));
  const bottom = Math.max(...footprints.map(({ z, size }) => z + size));
  const span = (from: number, to: number) =>
    Array.from({ length: to - from }, (_, index) => from + index);
  return span(top, bottom).map(
    (z) =>
      `  ${span(left, right)
        .map((x) => symbols.get(`${x},${z}`) ?? '·')
        .join(' ')}`,
  );
}

/**
 * Formats a greenhouse answer for the terminal: the mutation's title, then its special
 * rule as a sentence, or its layout as a grid, a legend naming each plant and its surface,
 * and the input mutations, each with the command that shows its own layout.
 *
 * @param item - The mutation, as the title shows it.
 * @param answer - The layout query's answer for it.
 * @param nameOf - The shown name of the item with this id.
 */
export function formatGreenhouse(
  item: Pick<Item, 'id' | 'displayName'>,
  answer: GreenhouseLayout,
  nameOf: (id: string) => string,
): string {
  const title = style.title(`${item.id}  ${item.displayName}`);
  if (answer.kind === 'special')
    return [title, '', `${item.displayName} ${RULES[answer.rule]}`].join('\n');

  // A letter stands for a kind of 1x1 plant, or for one large plant, so two large
  // neighbours of one kind still show where each stands.
  const unitOf = (placed: PlacedPlant) =>
    placed.size === 1
      ? keyOf(placed)
      : `${keyOf(placed)}@${placed.x},${placed.z}`;
  const units = [...new Set(answer.plants.map(unitOf))];
  const symbolOf = (placed: PlacedPlant) =>
    String.fromCharCode('A'.charCodeAt(0) + units.indexOf(unitOf(placed)));
  const distinct = answer.plants.filter(
    (plant, index, all) =>
      all.findIndex((other) => keyOf(other) === keyOf(plant)) === index,
  );
  const legend = distinct.map((placed) => {
    const symbols = new Set(
      answer.plants
        .filter((other) => keyOf(other) === keyOf(placed))
        .map(symbolOf),
    );
    const named =
      placed.plant.kind === 'fire'
        ? 'Fire'
        : `${placed.plant.id}  ${nameOf(placed.plant.id)}`;
    return `  ${[...symbols].join(' ')}  ${named} · ${surfaceText(placed.surface)}`;
  });
  const inputs = distinct.flatMap(({ plant, mutation }) =>
    mutation && plant.kind === 'item'
      ? [`  emerald greenhouse ${plant.id}  ${nameOf(plant.id)}`]
      : [],
  );
  return [
    title,
    '',
    style.heading('Layout'),
    ...gridLines(answer.target, answer.plants, symbolOf),
    '',
    style.heading('Plants'),
    `  *  ${item.id}  ${item.displayName} · ${surfaceText(answer.target.surface)}`,
    ...legend,
    ...(inputs.length > 0
      ? ['', style.heading('Input mutations'), ...inputs]
      : []),
  ].join('\n');
}
