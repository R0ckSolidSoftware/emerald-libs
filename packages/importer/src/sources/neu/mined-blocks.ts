// NEU's mining blocks: one file per block a player mines, naming the item breaking it
// drops. They are the evidence for the Gathering way of a mined item no collection counts.
import { readdir } from 'node:fs/promises'
import { join, sep } from 'node:path'
import { z } from 'zod'
import type { CoverageEntry } from '@r0cksolid/emerald-core'
import { MinedBlockSchema } from '@r0cksolid/emerald-core/items'
import type { MinedBlock } from '@r0cksolid/emerald-core/items'
import { readJson } from '../../shared/checked.ts'
import { stripDecoration } from '../../shared/formatting.ts'

/** Where NEU keeps its mining block files, in subdirectories too, in a checkout. */
const BLOCKS_DIRECTORY = 'mining/blocks'

/**
 * The fields of a block file the importer reads, each held to its record's constraint. NEU
 * writes `baseDrop` as an item id in its own form, a damage value after a hyphen
 * (`INK_SACK-4`). The block's appearances and strength are not read.
 */
const BlockFileSchema = z.object({
  name: MinedBlockSchema.shape.name,
  baseDrop: MinedBlockSchema.shape.drop,
  breakingPower: MinedBlockSchema.shape.breakingPower,
})

/**
 * Reads every mining block file of a NEU checkout into one mined block record each.
 *
 * @param directory - The NEU checkout.
 * @param hasItemFile - Whether an item id has an item file.
 * @returns The records whose drop has an item file, by file path, each name as plain text
 * ({@link stripDecoration}), and a `block` skipped entry for each other block.
 * @throws Error when the blocks directory is missing, or a block file is not JSON or does
 * not fit {@link BlockFileSchema}, naming the file.
 */
export async function readMinedBlocks(
  directory: string,
  hasItemFile: (id: string) => boolean,
): Promise<{ minedBlocks: Array<MinedBlock>; skipped: Array<CoverageEntry> }> {
  // A recursive listing separates directories the platform's way; a path in the meta
  // always uses `/`, so the order and the skipped entries are the same on every platform.
  const files = (await readdir(join(directory, BLOCKS_DIRECTORY), { recursive: true }))
    .filter((name) => name.endsWith('.json'))
    .map((name) => `${BLOCKS_DIRECTORY}/${name.split(sep).join('/')}`)
    .sort()
  const minedBlocks: Array<MinedBlock> = []
  const skipped: Array<CoverageEntry> = []
  for (const file of files) {
    const block = await readJson(directory, file, BlockFileSchema)
    const { baseDrop, breakingPower } = block
    const name = stripDecoration(block.name)
    if (hasItemFile(baseDrop)) {
      minedBlocks.push({ name, drop: baseDrop, breakingPower })
    } else {
      skipped.push({
        kind: 'block',
        file,
        reason: `Mined block ${name} drops ${baseDrop}, which has no item file.`,
      })
    }
  }
  return { minedBlocks, skipped }
}
