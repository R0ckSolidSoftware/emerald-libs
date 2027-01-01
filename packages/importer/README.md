# @r0cksolid/emerald-importer

The importer builds the item snapshot that `@r0cksolid/emerald-core` ships. It reads the upstream sources, from NEU's item files to the Minecraft client jar, and writes the records, their provenance and the icon manifest into `packages/core/data/`. It is a private workspace package: nothing imports it at runtime, and it is never published.

## Run it

From the repository root, with `git` and network access:

```sh
pnpm items:import
pnpm items:import --recorded
pnpm items:import <repository>
```

The first clones each checkout source at its latest revision and resolves the official inputs again. `--recorded` re-imports from the revisions, pins and wiki pages' revisions the committed `snapshot.meta.json` records, so an importer change can be reviewed as a data diff. A repository argument, such as a local NEU checkout, replaces the NEU repository in either mode. [Refreshing the snapshot](../../docs/ITEMS.md#refreshing-the-snapshot) describes both modes, what a refresh rejects, how to review one, and the GitHub workflow that runs it.

## Output

The importer writes `snapshot.json`, `greenhouse.json`, `levels.json`, `loot.json`, `shards.json`, `npcs.json`, `pets.json`, `recipes.json`, `mobs.json`, `snapshot.meta.json`, `icon-manifest.json` and each source's `LICENSE*` notice into `packages/core/data/`, and is the only code that writes there. The directory is tracked by Git, so `git restore packages/core/data` undoes a bad refresh. A killed run can leave a `.items-import-*` staging directory beside the files; Git ignores it, and it is safe to delete.

## Where to start

- `src/cli.ts` is the `pnpm items:import` entry. It clones the checkout sources, downloads the pinned official inputs, and pins the Minecraft release in `MINECRAFT_VERSION`.
- `DATA_SOURCES` in `src/data-sources.ts` lists the sources whose notice travels with the data: each one's notice file and, for a checkout source, the repository it is cloned from. Hypixel's collections and items resources have no notice and so no entry.
- `importDirectory` in `src/import.ts` turns the sources into the snapshot, meta and icon manifest. Its doc comment lists every fault that rejects an import.
- `checkData` in `src/check-data.ts` checks the data files against the core's schemas and rules.
- `writeImport` in `src/write-import.ts` runs those checks and the icon manifest's, then stages and writes the import. `src/data-files.ts` names each data file and writes its text.
- `src/manifest.ts` owns the icon manifest's contract and `RENDERER`, which the texture addon reads.
- `src/minecraft/` downloads and reads the client jar, the Hypixel pack and Unifont.
- `wikiReader` in `src/wiki.ts` reads the Hypixel SkyBlock Wiki's pages, each pinned by revision. A module that needs one asks the import's `wiki` for its titles, as `readAnvil` in `src/anvil.ts` does, and adds what it derives to `WIKI_NOTICE`. `src/mob-health.ts` joins the wiki's tables of mobs to NEU's mob variants; [Mob health](../../docs/ITEMS.md#mob-health) describes them.

Each other source has a reader of its own, described with its data: [shards](../../docs/SHARDS.md), [Greenhouse](../../docs/GREENHOUSE.md), [collections](../../docs/ITEMS.md#collections) and [skill actions](../../docs/ITEMS.md#skill-actions). [Item icons and glyphs](../../docs/ICONS.md) covers how icons and glyphs are resolved into the manifest.

## Tests

The tests run with `pnpm test`. `testing/` holds one directory of upstream files per checkout source, which they parse, and `src/committed-data.test.ts` checks that the committed snapshot, meta and icon manifest agree.
