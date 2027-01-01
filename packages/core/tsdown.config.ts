import { prepared, snapshotDefines } from '../../snapshot.config.ts'
import { thirdPartyNotices } from '../../third-party-notices.config.ts'
import { defineConfig } from 'tsdown'

// Builds the published copy of `@r0cksolid/emerald-core`: ESM and declarations for its public
// entries into `dist/`, with `prepared.json`, what the loader needs of the snapshot at once.
// The code inlines the parts of Zod it uses, since importing the installed copy's files takes
// longer than everything else a load does. The declarations import the installed copy, the
// consumer's own through the peer dependency, so the core's schemas have the types of the
// consumer's Zod and compose with its schemas. Development and tests run on the sources instead.
export default defineConfig({
  define: snapshotDefines,
  entry: {
    index: 'src/index.ts',
    loader: 'src/loader.ts',
    greenhouse: 'src/greenhouse/index.ts',
    levels: 'src/levels/index.ts',
    loot: 'src/loot/index.ts',
    shards: 'src/shards/index.ts',
    npcs: 'src/npcs/index.ts',
    pets: 'src/pets/index.ts',
    recipes: 'src/recipes/index.ts',
    mobs: 'src/mobs/index.ts',
  },
  format: 'esm',
  platform: 'node',
  dts: true,
  deps: {
    alwaysBundle: ['zod'],
    onlyBundle: ['zod'],
    dts: { neverBundle: ['zod'] },
  },
  plugins: [
    thirdPartyNotices,
    {
      name: 'prepared-snapshot',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'prepared.json',
          source: prepared,
        })
      },
    },
  ],
})
