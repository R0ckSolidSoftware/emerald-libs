import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isMissing } from '../errors.ts'
import { isJsonObject, parseJsonText } from '../json.ts'
import type { Json } from '../json.ts'

/** How long one request may take, a whole jar included, before it is abandoned. */
const FETCH_TIMEOUT_MS = 120_000

/** Fetches and parses JSON; tests pass their own, so they never touch the network. */
export type FetchJson = (url: string, headers?: Readonly<Record<string, string>>) => Promise<Json>

/** Fetches a body as bytes; tests pass their own, so they never touch the network. */
export type FetchBytes = (url: string, headers?: Readonly<Record<string, string>>) => Promise<Uint8Array>

/**
 * Fetches a URL for its body.
 *
 * @param url - The address.
 * @param headers - What to send besides fetch's own headers.
 * @returns The response.
 * @throws Error when the server does not answer 200.
 */
async function fetchOk(url: string, headers: Readonly<Record<string, string>> = {}): Promise<Response> {
  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  })
  if (!response.ok) {
    throw new Error(`${url} answered ${response.status}.`)
  }
  return response
}

/** Fetches JSON over the network. */
export const fetchJson: FetchJson = async (url, headers) => parseJsonText(await (await fetchOk(url, headers)).text())

/** Fetches bytes over the network. */
export const fetchBytes: FetchBytes = async (url, headers) =>
  new Uint8Array(await (await fetchOk(url, headers)).arrayBuffer())

/**
 * Parses JSON from bytes that must be UTF-8.
 *
 * @param bytes - The body.
 * @returns The parsed value.
 * @throws Error when the bytes are not UTF-8 or not JSON.
 */
export function parseJson(bytes: Uint8Array): Json {
  return parseJsonText(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
}

/**
 * Reads a nested property of parsed JSON.
 *
 * @param value - Parsed JSON.
 * @param keys - The property names, outermost first.
 * @returns The value, or `undefined` when any step is not an object.
 */
export function at(value: Json | undefined, ...keys: Array<string>): Json | undefined {
  return keys.reduce<Json | undefined>(
    (current, key) => (isJsonObject(current) && Object.hasOwn(current, key) ? current[key] : undefined),
    value,
  )
}

/**
 * Hashes bytes as their pins name them.
 *
 * @param bytes - The bytes.
 * @returns Their lower-case hex SHA-1.
 */
export function sha1Of(bytes: Uint8Array): string {
  return createHash('sha1').update(bytes).digest('hex')
}

/**
 * Checks bytes against the SHA-1 that names them.
 *
 * @param bytes - The bytes.
 * @param sha1 - The expected SHA-1.
 * @param name - What the bytes are, for the error.
 * @throws Error when the bytes have another SHA-1.
 */
export function checkSha1(bytes: Uint8Array, sha1: string, name: string): void {
  const actual = sha1Of(bytes)
  if (actual !== sha1) {
    throw new Error(`${name} has SHA-1 ${actual}, but ${sha1} was expected.`)
  }
}

/** A pinned download: where it comes from, its SHA-1, and its name in the cache. */
export type PinnedFile = { name: string; url: string; sha1: string }

/**
 * Gets a pinned file through a cache directory, downloading it when the cache lacks it.
 *
 * @remarks
 * A cached file that fails its SHA-1, left by a tampered or damaged cache, is ignored and
 * downloaded again. A download is checked before it is kept, written under a temporary
 * name in the cache directory and renamed onto its final name, so an interrupted run never
 * leaves a truncated file under that name.
 *
 * @param file - The file's name in the cache, its address and its pinned SHA-1.
 * @param cache - The cache directory.
 * @param fetch - Fetches the file.
 * @returns The checked bytes, cached or downloaded.
 * @throws Error naming the file and the cache directory when the cache cannot be read or
 * written, or the download fails or does not match the pin.
 */
export async function cachedDownload(file: PinnedFile, cache: string, fetch: FetchBytes): Promise<Uint8Array> {
  const path = join(cache, file.name)
  const cached = await readFile(path).catch((error: unknown) => {
    if (isMissing(error)) {
      return undefined
    }
    throw new Error(`Could not read ${file.name} in ${cache}.`, {
      cause: error,
    })
  })
  if (cached && sha1Of(cached) === file.sha1) {
    return cached
  }
  const bytes = await fetch(file.url)
  const actual = sha1Of(bytes)
  if (actual !== file.sha1) {
    throw new Error(
      `${file.name} from ${file.url} has SHA-1 ${actual}, but the pin names ${file.sha1}; nothing was cached in ${cache}.`,
    )
  }
  const temporary = join(cache, `${file.name}.${randomUUID()}.tmp`)
  try {
    await mkdir(cache, { recursive: true })
    await writeFile(temporary, bytes)
    await rename(temporary, path)
  } catch (error) {
    await rm(temporary, { force: true })
    throw new Error(`Could not cache ${file.name} in ${cache}.`, {
      cause: error,
    })
  }
  return bytes
}
