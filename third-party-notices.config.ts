import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { TsdownPlugin } from 'tsdown'
import { z } from 'zod'

/**
 * The directory of the installed package a bundled module comes from, or `undefined` for
 * the workspace's own sources. pnpm's store nests packages, so the last `node_modules`
 * segment names the package.
 */
function packageRootOf(moduleId: string): string | undefined {
  const parts = moduleId.split(/[\\/]/)
  const at = parts.lastIndexOf('node_modules')
  if (at === -1) {
    return undefined
  }
  const width = parts[at + 1]?.startsWith('@') ? 2 : 1
  return parts.slice(0, at + 1 + width).join('/')
}

const ManifestSchema = z.object({ name: z.string(), version: z.string(), license: z.string().exactOptional() })

/**
 * Licence texts for bundled packages that ship none, copied from the upstream release they
 * were published from. A file is named `<name with / as +>@<version>.txt`, so a version bump
 * fails the build until its licence is copied again.
 */
const VENDORED_LICENCES = new URL('./apps/cli/licences/', import.meta.url)

/** One package's entry: its own licence file, else the vendored copy of its licence. */
function noticeOf(root: string): string {
  const { name, version, license } = ManifestSchema.parse(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')))
  const licenceFile = readdirSync(root).find((file) => /^licen[cs]e/i.test(file))
  const vendored = new URL(`${name.replace('/', '+')}@${version}.txt`, VENDORED_LICENCES)
  if (licenceFile === undefined && !existsSync(vendored)) {
    throw new Error(`${name}@${version} ships no licence file. Copy its licence into apps/cli/licences/.`)
  }
  const body = readFileSync(licenceFile === undefined ? vendored : join(root, licenceFile), 'utf8').trim()
  return `${name}@${version} (${license})\n\n${body}`
}

/**
 * Writes `THIRD-PARTY-NOTICES.txt` beside the bundle, with the licence of every package
 * the bundle inlines. Their licences require the notice to travel with the code, and the
 * bundle's modules decide the list, so it can't drift from what ships.
 */
export const thirdPartyNotices: TsdownPlugin = {
  name: 'third-party-notices',
  generateBundle(_options, bundle) {
    const roots = new Set(
      Object.values(bundle)
        .flatMap((file) => (file.type === 'chunk' ? file.moduleIds : []))
        .map(packageRootOf)
        .filter((root) => root !== undefined),
    )
    this.emitFile({
      type: 'asset',
      fileName: 'THIRD-PARTY-NOTICES.txt',
      source: [...roots]
        .sort()
        .map(noticeOf)
        .join(`\n\n${'-'.repeat(72)}\n\n`),
    })
  },
}
