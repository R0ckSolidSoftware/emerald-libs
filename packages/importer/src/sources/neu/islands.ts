import { z } from 'zod'
import { readJson } from '../../shared/checked.ts'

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
export const readIslands = async (directory: string): Promise<Record<string, string>> =>
  (await readJson(directory, ISLANDS_FILE, IslandsSchema)).area_names

/**
 * Names the island an NPC or a mob is on.
 *
 * @param islands - The names {@link readIslands} read.
 * @param islandId - The island.
 * @param holder - Who is on it, as the error names them, such as `NPC SANGER_NPC`.
 * @returns The island's shown name.
 * @throws Error naming both when the islands file does not name the island.
 */
export function islandName(islands: Readonly<Record<string, string>>, islandId: string, holder: string): string {
  const name = Object.hasOwn(islands, islandId) ? islands[islandId] : undefined
  if (name === undefined) {
    throw new Error(`The ${holder} is on island ${islandId}, which has no name in ${ISLANDS_FILE}.`)
  }
  return name
}
