# @r0cksolid/emerald-importer

The importer builds the item snapshot that `@r0cksolid/emerald-core` ships and the icons that `@r0cksolid/emerald-icons` ships. It reads the upstream sources, from NEU's item files to the Minecraft client jar, and writes the records and their provenance into `packages/core/data/`, and the icons and the icon manifest into `packages/icons/data/`. It is a private workspace package: nothing imports it at runtime, and it is never published.

## Run it

From the repository root, with `git` and network access:

```sh
pnpm items:import
pnpm items:import --recorded
pnpm items:import <repository>
```

The first clones each checkout source at its latest revision and resolves the official inputs again. `--recorded` re-imports from the revisions, pins and wiki pages' revisions the committed `meta.json` records, so an importer change can be reviewed as a data diff. A repository argument, such as a local NEU checkout, replaces the NEU repository in either mode. [Refreshing the snapshot](../../docs/ITEMS.md#refreshing-the-snapshot) describes both modes, what a refresh rejects, how to review one, and the GitHub workflow that runs it.

## Output

The importer writes the [data files](../../docs/ITEMS.md) into `packages/core/data/`, and `icons.json` and `icon-manifest.json` into `packages/icons/data/`. Each source's `LICENSE*` notice goes beside the data of every package that `DATA_SOURCES` names for it. The importer is the only code that writes to these directories. Git tracks them, so `git restore packages/core/data packages/icons/data` undoes a bad refresh. A killed run can leave a `.items-import-*` staging directory in either one; Git ignores it, and it is safe to delete.

## Where to start

The import itself is directly in `src/`. `src/sources/` reads the upstream sources, with a directory for each one that takes several files, `src/icons/` resolves the icons and builds their manifest, and `src/shared/` holds what several of them use.

- `src/cli.ts` is the `pnpm items:import` entry. It clones the checkout sources, downloads the pinned official inputs, and pins the Minecraft release in `MINECRAFT_VERSION`.
- `DATA_SOURCES` in `src/data-sources.ts` lists the sources whose notice travels with the data: each one's notice file, the packages that ship it and, for a checkout source, the repository it is cloned from. Hypixel's collections and items resources have no notice and so no entry.
- `importDirectory` in `src/import.ts` turns the sources into the records, meta, icons and icon manifest. Its doc comment lists every fault that rejects an import.
- `checkData` in `src/check-data.ts` checks the data files against the schemas and rules of the core and the icons package.
- `writeImport` in `src/write-import.ts` runs those checks and the icon manifest's, then stages and writes the import. `src/data-files.ts` names each data file and the directories they go in, and writes their text.
- `src/icons/manifest.ts` owns the icon manifest's contract and `RENDERER`, which the texture addon reads.
- `src/sources/minecraft/` downloads and reads the client jar, the Hypixel pack and Unifont.
- `wikiReader` in `src/sources/wiki/wiki.ts` reads the Hypixel SkyBlock Wiki's pages, each pinned by revision. A module that needs one asks the import's `wiki` for its titles, as `readAnvil` in `src/sources/wiki/anvil.ts` does, and adds what it derives to `WIKI_NOTICE`. `src/sources/wiki/mob-health.ts` joins the wiki's tables of mobs to NEU's mob variants; [Mob health](../../docs/ITEMS.md#mob-health) describes them.

Each other source has a reader of its own, described with its data: [shards](../../docs/SHARDS.md), [Greenhouse](../../docs/GREENHOUSE.md), [collections](../../docs/ITEMS.md#collections) and [skill actions](../../docs/ITEMS.md#skill-actions). [Item icons and glyphs](../../docs/ICONS.md) covers how icons and glyphs are resolved into the manifest.

## Tests

The tests run with `pnpm test`. `testing/` holds one directory of upstream files per checkout source, which they parse, and `src/committed-data.test.ts` checks that the committed records, meta, icons and icon manifest agree.
