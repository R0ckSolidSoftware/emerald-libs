# grind-core architecture

How the workspace is divided, the rules at its boundaries, and how the item icons are built. The item catalog and its icons have their own guides, [Item catalog](ITEMS.md) and [Item icons and glyphs](ICONS.md), and [Develop grind-core](DEVELOPMENT.md) has the commands.

## Workspace boundaries

- `packages/core` is `@grind/core`, the library. It owns the model of SkyBlock items, recipes and drop sources as TypeBox JSON Schemas with inferred types, the snapshot file format, the in-memory `ItemCatalog` with search, and the committed snapshot in `data/`. Its main entry, `src/index.ts`, re-exports the public API and imports nothing from Node, so any JavaScript runtime can use it; `createItemCatalog` builds a catalog from snapshot records already in memory. File access lives behind the `./loader` entry: `loadItemCatalog` in `src/loader.ts` reads a snapshot directory and, when given a generated-image directory, checks every PNG the snapshot references. `testing/` holds the fixture snapshot and the helpers that build small catalogs for tests.
- `packages/importer` is the build-time pipeline behind `pnpm items:import`. It reads NEU and SkyShards, the pinned Minecraft release, the official Hypixel pack, Hypixel's collections resource and GNU Unifont, and writes `snapshot.json`, `snapshot.meta.json`, `icon-manifest.json` and each source's `LICENSE*` notice into `packages/core/data/`. It depends on `@grind/core` for the model, and nothing imports it at runtime. Each data source is one entry in `src/data-sources.ts`, which both the importer and the texture export read. `testing/neu/` and `testing/skyshards/` hold the upstream files its tests parse.
- `packages/textures` is the texture addon, which turns the icon manifest into PNGs. It is a standalone workspace, described under [build-time assets](#build-time-assets).
- Applications live under `apps/`. An app uses the library only through its public entries, `@grind/core` and `@grind/core/loader`, never by importing a path into `packages/`, which `.oxlintrc.jsonc` rejects. Anything an app needs is then available to every caller.
- `apps/cli` is `@grind/cli`, the `grind` command, run with `pnpm grind`. It has two front ends over the same core queries. Its subcommands are the headless one, for scripts, agents and people alike, and bare `grind` in a terminal opens an interactive mode. Each subcommand is a thin wrapper: it loads a snapshot through the loader without generated icons, so it runs on a fresh checkout without Docker, calls one core query and prints its answer. A subcommand is declared once with `defineCommand`, which gives it argument parsing with Node's `parseArgs`, typed option values checked before the catalog loads, `--snapshot`, catalog loading, the unknown-id error and a generated `--help`; `src/main.ts` lists the commands and maps a failure to its exit code. A new subcommand is therefore one module and one line.

  The interactive mode lives in `src/interactive/`. A pure reducer over the catalog holds all of its behaviour: the search and item screens, their selection, and the history to go back through. A pure view turns that state into lines, reusing the subcommands' text rendering, so the item screen reads exactly as `grind ways` prints. One adapter module draws the lines and turns keys into the reducer's actions. It is the only module that imports the terminal library, `@earendil-works/pi-tui` ([ADR 0002](adr/0002-draw-the-interactive-cli-with-pi-tui.md)), which `.oxlintrc.jsonc` enforces. `src/main.ts` imports it only when the mode starts, so subcommands load no terminal code. That library, pinned exactly, is the app's one dependency besides `@grind/core`. See [Develop grind-core](DEVELOPMENT.md#use-the-grind-cli) for the commands and their output contract.

`.oxlintrc.jsonc` enforces the main-entry rule. Under `packages/core/src`, it rejects imports of Node modules and of the loader, except in `loader.ts`, the benchmark in `benchmark/`, and tests. Code that reads files belongs in the loader; everything else belongs behind the main entry. `index.ts` contains only re-exports, and a module it re-exports by name keeps its other exports internal to the package. Value import cycles fail the lint; type-only cycles are allowed.

The importer is the only writer of `packages/core/data/`. `.gitattributes` normalises every text file to LF, because the snapshot's exact bytes, like the texture addon's qualified inputs, are part of its identity, and the formatter ignores the directory so a refresh stays the only change to it. `packages/importer/src/committed-data.test.ts` checks that the committed snapshot, meta and icon manifest agree.

## Build-time assets

`packages/textures` owns PNG generation outside the library's workspace. Its own `package.json`, `pnpm-lock.yaml` and `pnpm-workspace.yaml` pin the native renderer (`block-model-renderer`) and `sharp`, and the root `pnpm-workspace.yaml` excludes the directory, so neither the root install nor `@grind/core` carries a rendering dependency. The addon reads the icon manifest's contract and the renderer pins from `packages/importer/src/manifest.ts`.

These files are the qualified renderer's inputs, and they must stay byte-identical:

- `packages/textures/renderer.Dockerfile`
- `packages/textures/renderer.Dockerfile.dockerignore`
- `packages/textures/renderer-packages.txt`
- `packages/textures/install-pnpm.mjs`
- `packages/textures/package.json`
- `packages/textures/pnpm-lock.yaml`
- `packages/textures/pnpm-workspace.yaml`

`renderer.Dockerfile` builds the native renderer image from exactly these files, and the generated icons' identities include that image. Changing any of them means requalifying the renderer and updating the pins in `QUALIFIED_RENDERER_IMAGE` and `QUALIFIED_RENDERER`, which renames every generated asset. `.gitattributes` keeps them LF on every platform, and `.oxfmtrc.json` keeps the formatter off the ones it would rewrite. [ADR 0001](adr/0001-identify-native-renderers-by-image-configuration.md) records why the renderer is identified by its image configuration digest and what requalifying involves.

`pnpm textures` enters through the host launcher, `packages/textures/host.ts`. It loads the renderer image, building it with timestamps normalised when the machine lacks it, and refuses to continue unless the image's id matches one of the two pinned digests. It then builds the root `Dockerfile`'s `asset-export` target with the current Docker context's daemon builder:

1. `asset-bundle` bundles the export entry, `packages/textures/export-cli.ts`, with Vite, leaving `sharp` and `block-model-renderer` to the renderer image's installed modules.
2. `asset-generation` runs on the renderer image. It copies only `icon-manifest.json` and `LICENSE*` from `packages/core/data`, so a change to the snapshot alone keeps this layer and the export cached. The export validates the manifest on its own, acquires the pinned Minecraft and Hypixel archives, renders the icons through a locked BuildKit cache, draws the glyphs, and checks each committed notice as its entry in `packages/importer/src/data-sources.ts` requires.
3. `asset-export` holds only the generated PNGs and the notices with their `asset-notices/index.txt`. Renderer code, native dependencies, source archives and caches stay in the build stages.

A generated PNG's name is its asset identity, a hash of what it was made from, so a changed picture or framing ships under a new name: `<asset identity>-native.png` for a sprite at its native size, `<asset identity>-32.png` and `<asset identity>-48.png` for rendered models, and `<asset identity>-glyph.png` for each game-font glyph. The snapshot records each item's icon as a generated asset identity and variant, a player head's skin hash, or `none` when it has no picture, and its glyph table names each glyph's asset identity. Given the generated-image directory, the loader checks every referenced PNG before indexing and reads each glyph's size from its PNG header. Without one, it reads no images, and the catalog has no glyphs.
