// How to spawn one mutation, as the plants to place around it on the 10x10 grid.
import type { DeepReadonly } from '../shared/deep-readonly.ts';
import type { Greenhouse } from './greenhouse.ts';
import type {
  Footprint,
  GreenhouseLayout,
  MutationRecord,
  PlacedPlant,
} from './schema.ts';

/** The Greenhouse is a square grid of this many slots a side. */
export const GRID = 10;

/** A slot as one number, `z * GRID + x`, so a set can hold it. */
type Slot = number;

type Corner = Pick<Footprint, 'x' | 'z'>;
type Square = Corner & Pick<Footprint, 'size'>;

const slotAt = ({ x, z }: Corner): Slot => z * GRID + x;
const cornerOf = (slot: Slot): Corner => ({
  x: slot % GRID,
  z: Math.floor(slot / GRID),
});

/** The whole numbers from `from` up to, but not including, `to`. */
const range = (from: number, to: number) =>
  Array.from({ length: to - from }, (_, index) => from + index);

/** The slots a footprint covers. */
const slotsOf = ({ x, z, size }: Square): Slot[] =>
  range(z, z + size).flatMap((row) =>
    range(x, x + size).map((column) => slotAt({ x: column, z: row })),
  );

const onGrid = (at: number) => at >= 0 && at < GRID;

/**
 * A footprint's ring: every on-grid slot 8-way adjacent to it, minus the footprint, in
 * row order. A requirement counts the slots of its plant inside the target's ring, so a
 * large neighbour counts once per slot inside it.
 */
function ringSlots({ x, z, size }: Square): Slot[] {
  const inside = (column: number, row: number) =>
    column >= x && column < x + size && row >= z && row < z + size;
  return range(z - 1, z + size + 1).flatMap((row) =>
    range(x - 1, x + size + 1).flatMap((column) =>
      onGrid(column) && onGrid(row) && !inside(column, row)
        ? [slotAt({ x: column, z: row })]
        : [],
    ),
  );
}

/**
 * Answers how to spawn a mutation: its special rule, or a layout that centres the target
 * on the grid and places each required plant in its ring.
 *
 * @param greenhouse - The lookups that tell where each required plant can stand, and
 * whether it is a mutation.
 * @param mutation - The mutation's record.
 */
export function layoutOf(
  { get, siteOf }: Pick<Greenhouse, 'get' | 'siteOf'>,
  mutation: DeepReadonly<MutationRecord>,
): GreenhouseLayout {
  const { id, size, surface } = mutation;
  if ('special' in mutation) {
    return { kind: 'special', id, rule: mutation.special };
  }
  const corner = Math.floor((GRID - size) / 2);
  const target = { x: corner, z: corner, size, surface };
  const needs = mutation.requirements.map(({ plant, count }) => {
    const site = siteOf(plant);
    // The importer refuses a requirement on a plant without a record, so this never throws.
    if (!site) {
      throw new Error(`${id} requires a plant with no record.`);
    }
    return {
      plant,
      count,
      ...site,
      mutation: plant.kind === 'item' && get(plant.id) !== undefined,
    };
  });
  const plants = arrange(target, needs);
  // The committed test finds a layout for every committed mutation.
  if (!plants) {
    throw new Error(`No layout on the grid spawns ${id}.`);
  }
  return { kind: 'layout', id, target, plants };
}

/** A requirement, with where its plant stands and whether it is a mutation. */
type Need = Omit<PlacedPlant, 'x' | 'z'> & { readonly count: number };

const placedAt = (
  { plant, size, surface, mutation }: Need,
  { x, z }: Corner,
): PlacedPlant => ({ plant, x, z, size, surface, mutation });

const total = (needs: readonly Need[]) =>
  needs.reduce((sum, { count }) => sum + count, 0);

/** Every corner where a plant of this size reaches the ring, the farthest-reaching first. */
function cornersReaching(size: Footprint['size'], ring: ReadonlySet<Slot>) {
  return range(0, GRID - size + 1)
    .flatMap((z) =>
      range(0, GRID - size + 1).map((x) => {
        const slots = slotsOf({ x, z, size });
        const reach = slots.filter((slot) => ring.has(slot)).length;
        return { corner: { x, z }, slots, reach };
      }),
    )
    .filter(({ reach }) => reach > 0)
    .toSorted((a, b) => b.reach - a.reach);
}

/**
 * Places the needs around a target. Large plants go first, by a search that tries the
 * corners reaching the most ring slots first and stops each plant once its count is met.
 * The 1x1 plants then take exactly their counts of the ring slots left. Each need names a
 * different plant, as the importer checks, so no ring slot counts toward two needs.
 *
 * @returns The placed plants, or `undefined` when no arrangement fits the grid.
 */
function arrange(
  target: Square,
  needs: readonly Need[],
): PlacedPlant[] | undefined {
  const ring = ringSlots(target);
  const inRing = new Set(ring);
  const small = needs.filter(({ size }) => size === 1);
  const large = needs
    .filter(({ size }) => size > 1)
    .map((need) => ({ need, corners: cornersReaching(need.size, inRing) }));

  // Places large plants for need `index` until `owed` ring slots are met. Its corners are
  // tried from `from` on, so two plants of one need are never tried in both orders.
  const search = (
    index: number,
    owed: number,
    from: number,
    taken: ReadonlySet<Slot>,
    placed: readonly PlacedPlant[],
  ): PlacedPlant[] | undefined => {
    const free = ring.filter((slot) => !taken.has(slot));
    const current = large[index];
    if (!current) {
      if (free.length < total(small)) {
        return undefined;
      }
      return [
        ...placed,
        ...small.flatMap((need) =>
          free
            .splice(0, need.count)
            .map((slot) => placedAt(need, cornerOf(slot))),
        ),
      ];
    }
    if (owed <= 0) {
      return search(index + 1, owedBy(index + 1), 0, taken, placed);
    }
    const later =
      total(large.slice(index + 1).map(({ need }) => need)) + total(small);
    for (const [order, { corner, slots, reach }] of current.corners.entries()) {
      if (order < from || slots.some((slot) => taken.has(slot))) {
        continue;
      }
      if (free.length - reach < later + Math.max(owed - reach, 0)) {
        continue;
      }
      const found = search(
        index,
        owed - reach,
        order + 1,
        new Set([...taken, ...slots]),
        [...placed, placedAt(current.need, corner)],
      );
      if (found) {
        return found;
      }
    }
    return undefined;
  };
  const owedBy = (index: number) => large[index]?.need.count ?? 0;
  return search(0, owedBy(0), 0, new Set(slotsOf(target)), []);
}
