import type { DeepReadonly } from '../shared/deep-readonly.ts';
import { once } from '../shared/once.ts';
import { layoutOf } from './layout.ts';
import type {
  GreenhouseData,
  GreenhouseLayout,
  MutationRecord,
  Plant,
  PlantSite,
} from './schema.ts';

/**
 * Lookups over the Greenhouse's records. Unknown ids answer `undefined`. Results are shared
 * with every caller; they are read-only types, not frozen objects.
 */
export type Greenhouse = {
  /** Every mutation, in the source's order. */
  readonly all: () => DeepReadonly<MutationRecord[]>;
  /** The mutation with this id: its size, its surface and what it spawns from. */
  readonly get: (id: string) => DeepReadonly<MutationRecord> | undefined;
  /**
   * Where a plant can stand, a mutation or not. It takes a plant rather than an id, so it
   * can answer for Fire. Every plant a requirement names has an answer.
   */
  readonly siteOf: (plant: DeepReadonly<Plant>) => PlantSite | undefined;
  /**
   * How to spawn the mutation with this id: a layout of plants to place around it, or its
   * special rule.
   */
  readonly layoutFor: (id: string) => GreenhouseLayout | undefined;
};

/** A plant's identity, which no item id can share with Fire. */
const plantKey = (plant: DeepReadonly<Plant>) =>
  plant.kind === 'fire' ? 'fire' : `item:${plant.id}`;

/**
 * Builds the Greenhouse's lookups, each index on first use.
 *
 * @param records - The content of `greenhouse.json`, which is trusted as it is: the importer
 * checks it, and other records can be checked with `GreenhouseDataSchema`.
 */
export function createGreenhouse({
  mutations,
  plants,
}: Pick<GreenhouseData, 'mutations' | 'plants'>): Greenhouse {
  const byId = once(
    () => new Map(mutations.map((mutation) => [mutation.id, mutation])),
  );
  const sites = once(
    () =>
      new Map(
        [
          ...plants,
          ...mutations.map(({ id, size, surface }) => ({
            plant: { kind: 'item' as const, id },
            size,
            surface,
          })),
        ].map(({ plant, size, surface }) => [
          plantKey(plant),
          { size, surface },
        ]),
      ),
  );
  const get: Greenhouse['get'] = (id) => byId().get(id);
  const siteOf: Greenhouse['siteOf'] = (plant) => sites().get(plantKey(plant));
  return {
    all: () => mutations,
    get,
    siteOf,
    layoutFor: (id) => {
      const mutation = get(id);
      return mutation && layoutOf({ get, siteOf }, mutation);
    },
  };
}
