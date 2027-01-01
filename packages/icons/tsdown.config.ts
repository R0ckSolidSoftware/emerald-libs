import { hash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'tsdown'
import { thirdPartyNotices } from '../../third-party-notices.config.ts'
import { IconsDataSchema } from './src/schema.ts'

const icons = readFileSync(new URL('data/icons.json', import.meta.url))
IconsDataSchema.parse(JSON.parse(icons.toString()))

// Builds the published copy of `@r0cksolid/emerald-icons`: ESM and declarations for its public
// entries into `dist/`. The code inlines the few functions it uses of the core, whose main
// entry would load every schema the core has, and, in the main entry, the parts of Zod it uses.
// The declarations import both from the installed packages, so their types are the consumer's
// own. Development and tests run on the sources instead.
export default defineConfig({
  // The data was checked above, so the loader checks only that it reads the same bytes.
  define: { ICONS_HASHES: JSON.stringify({ 'icons.json': hash('sha256', icons) }) },
  entry: { index: 'src/index.ts', loader: 'src/loader.ts' },
  format: 'esm',
  platform: 'node',
  dts: true,
  deps: {
    alwaysBundle: [/^@r0cksolid\/emerald-core(\/|$)/, 'zod'],
    onlyBundle: ['zod'],
    dts: { neverBundle: [/^@r0cksolid\/emerald-core(\/|$)/, 'zod'] },
  },
  plugins: [thirdPartyNotices],
})
