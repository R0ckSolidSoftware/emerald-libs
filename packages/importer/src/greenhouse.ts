import { Type } from 'typebox';
import {
  MutationRecordSchema,
  PlantSiteSchema,
  SurfaceSchema,
} from '@r0cksolid/emerald-core';
import type {
  MutationRecord,
  Plant,
  PlantRecord,
  SpecialRule,
} from '@r0cksolid/emerald-core';
import { misfit, readJson } from './checked.ts';

// Only the fields the records need are checked; drops, weights, stages, decay, water and
// effects are never read.

/** Where a SkyShards-Greenhouse plant can stand. */
const SiteShape = {
  size: PlantSiteSchema.properties.size,
  ground: SurfaceSchema,
};
/** SkyShards-Greenhouse's plant data, read for each plant's site and spawn conditions. */
const DataSchema = Type.Object({
  crops: Type.Record(Type.String(), Type.Object(SiteShape)),
  mutations: Type.Record(
    Type.String(),
    Type.Object({
      ...SiteShape,
      requirements: Type.Array(
        Type.Object({ crop: Type.String(), count: Type.Integer() }),
      ),
      special: Type.Optional(Type.String()),
    }),
  ),
});
/** Where the plant data lives in a SkyShards-Greenhouse checkout. */
export const DATA_FILE = 'public/greenhouse/data.json';

const item = (id: string): Plant => ({ kind: 'item', id });

/**
 * Each SkyShards-Greenhouse crop key's plant. Most are NEU item ids that differ from the
 * key, such as Cocoa Beans' `INK_SACK-3`; Fire is a block with no item.
 */
const PLANTS = new Map<string, Plant>([
  ['wheat', item('WHEAT')],
  ['potato', item('POTATO_ITEM')],
  ['carrot', item('CARROT_ITEM')],
  ['pumpkin', item('PUMPKIN')],
  ['melon', item('MELON')],
  ['cocoa_beans', item('INK_SACK-3')],
  ['sugar_cane', item('SUGAR_CANE')],
  ['cactus', item('CACTUS')],
  ['nether_wart', item('NETHER_STALK')],
  ['red_mushroom', item('RED_MUSHROOM')],
  ['brown_mushroom', item('BROWN_MUSHROOM')],
  ['moonflower', item('MOONFLOWER')],
  ['sunflower', item('DOUBLE_PLANT')],
  ['wild_rose', item('WILD_ROSE')],
  ['dead_plant', item('DEAD_PLANT')],
  ['fermento', item('FERMENTO')],
  ['fire', { kind: 'fire' }],
]);

/** The special rule each of SkyShards-Greenhouse's `special` labels names. */
const SPECIALS = new Map<string, SpecialRule>([
  ['requires_zero_adjacent', 'emptyRing'],
  ['all_positive_crop_effects', 'everyPositiveEffect'],
  ['explode_turtlellini_with_blastberry', 'turtlelliniExplosion'],
  ['grow_the_jerryseed', 'jerryseedQuest'],
]);

/** Whether an item's lore marks it a mutation: its last line ends in `MUTATION`. */
const isMutationItem = (lines: readonly string[] | undefined) =>
  lines?.at(-1)?.endsWith('MUTATION') === true;

/**
 * Reads the Greenhouse records from a SkyShards-Greenhouse checkout.
 *
 * @remarks
 * A mutation key is its item id in lower case, and a crop key goes through a hand-written
 * map. The checks guard against SkyShards-Greenhouse and NEU drifting apart, as the shard
 * import's do.
 *
 * @param directory - The SkyShards-Greenhouse checkout.
 * @param lore - Every NEU item's lore, by id.
 * @returns A plant record per crop and a mutation record per mutation, in source order.
 * @throws Error when the file is missing or misshapen. Otherwise the error names the key:
 * a crop key the map lacks, a crop whose item is not in NEU, a mutation that is not a NEU
 * mutation item (its lore ends in `MUTATION`), two mutation keys with one id, a NEU
 * mutation item with no mutation, a requirement on a key that is neither a
 * crop nor a mutation, an unknown special label, a special mutation with requirements, or
 * a record that does not fit the model.
 */
export async function readGreenhouse(
  directory: string,
  lore: ReadonlyMap<string, readonly string[]>,
): Promise<{ mutations: MutationRecord[]; plants: PlantRecord[] }> {
  const data = await readJson(directory, DATA_FILE, DataSchema);

  const plantOf = new Map<string, Plant>();
  const plants = Object.entries(data.crops).map(
    ([key, { size, ground }]): PlantRecord => {
      const plant = PLANTS.get(key);
      if (!plant) {
        throw new Error(
          `The SkyShards-Greenhouse crop ${key} has no entry in the plant map.`,
        );
      }
      if (plant.kind === 'item' && !lore.has(plant.id)) {
        throw new Error(
          `The SkyShards-Greenhouse crop ${key} maps to ${plant.id}, which is not a NEU item.`,
        );
      }
      plantOf.set(key, plant);
      return { plant, size, surface: ground };
    },
  );
  const keyOf = new Map<string, string>();
  for (const key of Object.keys(data.mutations)) {
    const id = key.toUpperCase();
    if (!isMutationItem(lore.get(id))) {
      throw new Error(
        `The SkyShards-Greenhouse mutation ${key} is not a NEU mutation item ${id}.`,
      );
    }
    const other = keyOf.get(id);
    if (other !== undefined) {
      throw new Error(
        `The SkyShards-Greenhouse mutations ${other} and ${key} are both ${id}.`,
      );
    }
    keyOf.set(id, key);
    plantOf.set(key, item(id));
  }
  // A mutation the source drops would vanish from the snapshot unnoticed.
  for (const [id, lines] of lore) {
    if (isMutationItem(lines) && !keyOf.has(id)) {
      throw new Error(
        `The NEU mutation item ${id} has no SkyShards-Greenhouse mutation.`,
      );
    }
  }

  const mutations = Object.entries(data.mutations).map(
    ([key, { size, ground, requirements, special }]) => {
      const site = { id: key.toUpperCase(), size, surface: ground };
      let record: MutationRecord;
      if (special === undefined) {
        const crops = requirements.map(({ crop }) => crop);
        const twice = crops.find(
          (crop, index) => crops.indexOf(crop) !== index,
        );
        if (twice !== undefined) {
          throw new Error(
            `The SkyShards-Greenhouse mutation ${key} requires ${twice} twice.`,
          );
        }
        record = {
          ...site,
          requirements: requirements.map(({ crop, count }) => {
            const plant = plantOf.get(crop);
            if (!plant) {
              throw new Error(
                `The SkyShards-Greenhouse mutation ${key} requires ${crop}, which is neither a crop nor a mutation.`,
              );
            }
            return { plant, count };
          }),
        };
      } else {
        const rule = SPECIALS.get(special);
        if (!rule) {
          throw new Error(
            `The SkyShards-Greenhouse mutation ${key} has the unknown special rule ${special}.`,
          );
        }
        if (requirements.length > 0) {
          throw new Error(
            `The SkyShards-Greenhouse mutation ${key} has both a special rule and requirements.`,
          );
        }
        record = { ...site, special: rule };
      }
      const problem = misfit(
        MutationRecordSchema,
        record,
        `The SkyShards-Greenhouse mutation ${key}`,
      );
      if (problem !== undefined) {
        throw new Error(problem);
      }
      return record;
    },
  );
  return { mutations, plants };
}
