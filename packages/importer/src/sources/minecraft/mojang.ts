import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Json } from '../../shared/json.ts'
import { at, parseJson } from '../../shared/json.ts'
import { checkSha1, fetchBytes } from '../../shared/download.ts'
import type { FetchBytes } from '../../shared/download.ts'

/** Where downloaded Minecraft files, the client jar and Unifont, are kept between runs. */
export const MINECRAFT_CACHE = join(tmpdir(), 'emerald-minecraft')

/** Where Mojang serves version metadata and asset indexes. */
export const PISTON_META = 'https://piston-meta.mojang.com/'

/** Mojang's list of every Minecraft version. */
const VERSION_MANIFEST = `${PISTON_META}mc/game/version_manifest_v2.json`

/**
 * Reads a release's version JSON through Mojang's version manifest.
 *
 * @remarks
 * The manifest is trusted by its address. The version JSON it names must come from
 * {@link PISTON_META} and match the SHA-1 the manifest lists for it before it is read.
 *
 * @param version - Such as `26.3`.
 * @param fetch - Fetches bytes.
 * @returns The parsed version JSON, which lists the client jar and the asset index.
 * @throws Error when the version is not listed, its JSON is not from Mojang, or the JSON
 * does not match its SHA-1.
 */
export async function versionJson(version: string, fetch: FetchBytes = fetchBytes): Promise<Json> {
  const versions = at(parseJson(await fetch(VERSION_MANIFEST)), 'versions')
  const entry = Array.isArray(versions) ? versions.find((candidate) => at(candidate, 'id') === version) : undefined
  if (entry === undefined) {
    throw new Error(`Minecraft ${version} is not in the version manifest.`)
  }
  const url = at(entry, 'url')
  const sha1 = at(entry, 'sha1')
  if (
    typeof url !== 'string' ||
    !url.startsWith(PISTON_META) ||
    typeof sha1 !== 'string' ||
    !/^[0-9a-f]{40}$/.test(sha1)
  ) {
    throw new Error(`The version manifest lists no Minecraft ${version} JSON from Mojang.`)
  }
  const bytes = await fetch(url)
  checkSha1(bytes, sha1, `Minecraft ${version}'s version JSON`)
  return parseJson(bytes)
}
