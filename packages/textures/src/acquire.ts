import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { isUint8Array } from 'node:util/types'
import type { IconSources } from '../../importer/src/icons/manifest.ts'
import { resourceArchive } from '../../importer/src/sources/minecraft/resources.ts'
import { hypixelLicense, minecraftLicense } from '../../importer/src/sources/minecraft/sources.ts'
import { atomicFile, managedRoot, regularBytes } from './assets.ts'

export type ArchiveRequest = (url: string, init: RequestInit) => Promise<Response>
/**
 * Limits on each archive download: one attempt's deadline, which covers the streamed body,
 * the number of attempts, the compressed archive's size in bytes, and the pause before each
 * retry. Tests pass shorter limits to `acquireSources`, which checks their bounds.
 */
export const DOWNLOAD_POLICY = {
  timeoutMs: 120_000,
  attempts: 3,
  maxBytes: 64 * 1024 * 1024,
  retryDelays: [250, 1000],
}
export type DownloadPolicy = typeof DOWNLOAD_POLICY

class RetryableError extends Error {}

/** Streams a bounded body under one deadline, including requests whose injected transport stalls. */
async function download(url: string, request: ArchiveRequest, policy: DownloadPolicy): Promise<Uint8Array> {
  for (let attempt = 0; attempt < policy.attempts; attempt++) {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        const error = new RetryableError('Archive request timed out.')
        controller.abort(error)
        reject(error)
      }, policy.timeoutMs)
    })
    const operation = async () => {
      let response: Response
      try {
        response = await request(url, {
          signal: controller.signal,
          redirect: 'error',
        })
      } catch (error) {
        if (error instanceof Error && error.cause instanceof Error && /redirect/i.test(error.cause.message)) {
          throw error
        }
        throw new RetryableError(`Archive transport failed: ${url}.`, {
          cause: error,
        })
      }
      if (!response.ok) {
        void response.body?.cancel().catch(() => undefined)
        const text = `${url} answered ${response.status}.`
        if ([408, 429].includes(response.status) || response.status >= 500) {
          throw new RetryableError(text)
        }
        throw new Error(text)
      }
      if (response.redirected) {
        throw new Error('Archive redirects are forbidden.')
      }
      const length = response.headers.get('content-length')
      if (length !== null && (!/^\d+$/.test(length) || Number(length) > policy.maxBytes)) {
        throw new Error('Archive exceeds byte limit.')
      }
      if (!response.body) {
        throw new Error('Archive response has no body.')
      }
      const reader = response.body.getReader()
      const cancel = () => {
        void reader.cancel().catch(() => undefined)
      }
      controller.signal.addEventListener('abort', cancel, { once: true })
      const chunks: Array<Uint8Array> = []
      let count = 0
      try {
        while (true) {
          const next = await reader.read().catch((error: unknown) => {
            throw new RetryableError('Archive body transport failed.', {
              cause: error,
            })
          })
          if (next.done) {
            break
          }
          const chunk: unknown = next.value
          if (!isUint8Array(chunk)) {
            throw new TypeError('Archive body is not bytes.')
          }
          count += chunk.length
          if (count > policy.maxBytes) {
            throw new Error('Archive exceeds byte limit.')
          }
          chunks.push(chunk)
        }
        controller.signal.throwIfAborted()
        return Buffer.concat(chunks, count)
      } finally {
        controller.signal.removeEventListener('abort', cancel)
        cancel()
      }
    }
    try {
      return await Promise.race([operation(), deadline])
    } catch (error) {
      clearTimeout(timer)
      controller.abort(error)
      if (!(error instanceof RetryableError) || attempt + 1 === policy.attempts) {
        throw error
      }
      await delay(policy.retryDelays[attempt] ?? 0)
    } finally {
      clearTimeout(timer)
    }
  }
  throw new Error('Archive attempt limit exhausted.')
}

/** Obtains only the two recorded official archives, checking hashes and notices on every use. */
export async function acquireSources(
  sources: IconSources,
  cacheRoot: string,
  request: ArchiveRequest = fetch,
  overrides: Partial<DownloadPolicy> = {},
) {
  const policy = { ...DOWNLOAD_POLICY, ...overrides }
  if (
    !Number.isInteger(policy.timeoutMs) ||
    policy.timeoutMs < 1 ||
    policy.timeoutMs > DOWNLOAD_POLICY.timeoutMs ||
    !Number.isInteger(policy.attempts) ||
    policy.attempts < 1 ||
    policy.attempts > 3 ||
    !Number.isInteger(policy.maxBytes) ||
    policy.maxBytes < 1 ||
    policy.maxBytes > DOWNLOAD_POLICY.maxBytes ||
    policy.retryDelays.length !== 2 ||
    policy.retryDelays.some((value) => !Number.isInteger(value) || value < 0 || value > 1000)
  ) {
    throw new Error('Invalid bounded download policy.')
  }
  if (
    !/^[0-9a-f]{40}$/.test(sources.minecraft.jarSha1) ||
    !/^[0-9a-f]{40}$/.test(sources.hypixel.sha1) ||
    sources.minecraft.jarUrl !== `https://piston-data.mojang.com/v1/objects/${sources.minecraft.jarSha1}/client.jar` ||
    sources.hypixel.url !==
      `https://resourcepacks.hypixel.net/SkyBlock/${sources.hypixel.deployId}/${sources.hypixel.packFormat}.zip`
  ) {
    throw new Error('Invalid official source pins.')
  }
  const cache = await managedRoot(cacheRoot)
  const specs = [
    {
      name: `minecraft-${sources.minecraft.jarSha1}.jar`,
      hash: sources.minecraft.jarSha1,
      url: sources.minecraft.jarUrl,
      license: minecraftLicense,
    },
    {
      name: `hypixel-${sources.hypixel.sha1}.zip`,
      hash: sources.hypixel.sha1,
      url: sources.hypixel.url,
      license: hypixelLicense,
    },
  ]
  const results = await Promise.allSettled(
    specs.map(async (source) => {
      const validate = (bytes: Uint8Array) => {
        if (createHash('sha1').update(bytes).digest('hex') !== source.hash) {
          throw new Error(`Archive SHA-1 mismatch: ${source.name}.`)
        }
        resourceArchive([bytes])
        return source.license(bytes)
      }
      const cached = await regularBytes(cache, source.name, policy.maxBytes)
      if (cached) {
        try {
          return { bytes: cached, notice: validate(cached) }
        } catch {
          /* A corrupt source cache receives one bounded reacquisition sequence. */
        }
      }
      const bytes = await download(source.url, request, policy)
      const notice = validate(bytes)
      await atomicFile(cache, source.name, bytes)
      return { bytes, notice }
    }),
  )
  const failed = results.find((result) => result.status === 'rejected')
  if (failed?.status === 'rejected') {
    const error: unknown = failed.reason
    throw error
  }
  const archives = results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []))
  const minecraft = archives[0]
  const hypixel = archives[1]
  if (!minecraft || !hypixel) {
    throw new Error('Missing official archive.')
  }
  return {
    resources: resourceArchive([minecraft.bytes, hypixel.bytes]),
    notices: { minecraft: minecraft.notice, hypixel: hypixel.notice },
  }
}
