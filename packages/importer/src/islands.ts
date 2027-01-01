import { z } from 'zod'
import type { Snapshot } from '@r0cksolid/emerald-core'
import { readJson } from './checked.ts'

/** Where NEU names its islands in a checkout. */
const ISLANDS_FILE = 'constants/islands.json'

/** The part of NEU's islands file the importer reads: each island's name, by id. */
const IslandsSchema = z.object({
  area_names: z.record(z.string(), z.string().min(1)),
})

/**
 * Reads the name of every island NEU names.
 *
 * @param directory - The NEU checkout.
 * @returns Each island's shown name, by id, in the file's order.
 * @throws Error when the file is missing, is not JSON, or has no `area_names` of names.
 */
export const readIslands = async (directory: string): Promise<Snapshot['islands']> =>
  (await readJson(directory, ISLANDS_FILE, IslandsSchema)).area_names

/**
 * Names an NPC's island.
 *
 * @param islands - The names {@link readIslands} read.
 * @param npcId - The NPC, for the error.
 * @param islandId - The island it stands on.
 * @returns The island's shown name.
 * @throws Error naming the NPC and the island when the islands file does not name it.
 */
export function npcIslandName(islands: Snapshot['islands'], npcId: string, islandId: string): string {
  const name = Object.hasOwn(islands, islandId) ? islands[islandId] : undefined
  if (name === undefined) {
    throw new Error(`The NPC ${npcId} stands on island ${islandId}, which has no name in ${ISLANDS_FILE}.`)
  }
  return name
}

/**
 * Words a warning for each mob's island id the islands file does not name. The mob variant
 * keeps the id, which the catalog then shows as the island's name.
 *
 * @param islands - The names {@link readIslands} read.
 * @param ids - The island ids one file's mob variants name; `undefined` for a variant with none.
 * @returns One warning per unnamed id, in the order given.
 */
export const unnamedIslands = (islands: Snapshot['islands'], ids: ReadonlyArray<string | undefined>): Array<string> =>
  ids.flatMap((id) =>
    id === undefined || Object.hasOwn(islands, id)
      ? []
      : [`Island ${id} has no name in ${ISLANDS_FILE}, so it is shown as its id.`],
  )
