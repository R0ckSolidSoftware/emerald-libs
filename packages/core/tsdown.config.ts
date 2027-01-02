import { snapshotDefines } from '../../snapshot.config.ts'
import { thirdPartyNotices } from '../../third-party-notices.config.ts'
import { defineConfig } from 'tsdown'

// Builds the published copy of `@r0cksolid/emerald-core`: ESM and declarations for its public
// entries into `dist/`. The code inlines the parts of Zod it uses, since importing the installed
// copy's files takes longer than everything else a load does. The declarations import the installed copy, the
// consumer's own through the peer dependency, so the core's schemas have the types of the
// consumer's Zod and compose with its schemas. Development and tests run on the sources instead.
export default defineConfig({
  define: snapshotDefines,
  entry: {
    index: 'src/index.ts',
    loader: 'src/loader.ts',
    items: 'src/modules/items/index.ts',
    greenhouse: 'src/modules/greenhouse/index.ts',
    levels: 'src/modules/levels/index.ts',
    loot: 'src/modules/loot/index.ts',
    shards: 'src/modules/shards/index.ts',
    npcs: 'src/modules/npcs/index.ts',
    pets: 'src/modules/pets/index.ts',
    recipes: 'src/modules/recipes/index.ts',
    mobs: 'src/modules/mobs/index.ts',
    plan: 'src/plan/index.ts',
    // Not a public entry: it gives the ways and the plan files of their own. In a file with their
    // schemas, a consumer's bundler would keep Zod along with either.
    queries: 'src/plan/plan.ts',
  },
  format: 'esm',
  platform: 'node',
  dts: true,
  deps: {
    alwaysBundle: ['zod'],
    onlyBundle: ['zod'],
    dts: { neverBundle: ['zod'] },
  },
  plugins: [thirdPartyNotices],
})
