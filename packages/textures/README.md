# Finished inventory icon generator

`generateIcons(manifest, resources, outputDirectory)` writes transparent PNGs for each deduplicated recipe in a validated icon manifest and returns their asset identities, relative filenames and dimensions. Remote-head and no-picture mappings produce no output and read no pixels. The package is `@emerald/textures`, a private package in the root workspace. It draws with TypeScript that Node runs directly, its only dependency is `fflate`, and it adds no rendering dependency to `@emerald/core`.

Sprites keep their native dimensions. Each layer is its texture's first animation frame; a fixed tint multiplies RGB while preserving alpha, and the layers compose in order with source-over. Models are drawn by `rasterise` in `raster.ts` at each of the renderer's model sizes, 32 and 48 pixels. Multiple recipe parts compose in their recorded order. Each image stays decoded until it is encoded, once, as its file. [Item icons and glyphs](../../docs/ICONS.md#rendering) describes the rasteriser and where its lighting comes from.

Outputs are named `<asset identity>-native.png` or `<asset identity>-32.png` and `<asset identity>-48.png`. Only recipes referenced by the manifest can produce an output. Source models, face UVs, GUI transforms, tints and declared atlas membership come from the manifest; the generator does not select catalogue branches or add entity rendering.

## Pixel code

- `png.ts`: `decodePng` and `encodePng`, the PNG codec on `fflate`. It decodes the forms the pinned sources use, refuses any image with more pixels than 4096 × 4096 before inflating, and encodes unfiltered RGBA8 with `fflate`'s deflate, so the same image gives the same bytes on every platform.
- `image-ops.ts`: the first animation frame, tint and composite for sprites, and crop, trim, resize and pad for glyphs.
- `raster.ts`: `rasterise`, the block-model rasteriser with Minecraft 26.3's GUI lighting. Each lighting constant cites the class or shader in the client jar it came from.

`RENDERER` in `packages/importer/src/manifest.ts` names this code in every generated id. `validateForRenderer` in `generate.ts` replaces `validateManifest` for generation, the build and the export, and refuses a manifest whose renderer descriptor differs from `RENDERER`. Any change to the pixels these modules or `generate.ts` produce must bump `RENDERER.revision`; [Revisions and the golden list](../../docs/ICONS.md#revisions-and-the-golden-list) gives the rule.

The source reader must already contain verified official archives matching the manifest pins. The generator decodes every texture with `decodePng`, which refuses malformed, unsupported and oversized PNGs; acquisition and archive verification belong to its caller. Missing or malformed textures fail generation. Source archives, raw textures and finished upstream PNGs stay outside Git.

The low-level generator writes to the caller's output directory. Use the build interface below when acquiring, caching and publishing a complete set. A snapshot's display icons select finished PNGs under `/generated-icons/` through the shared native/sized filename contract in `packages/core/src/icon-path.ts`.

`writeGlyphs(manifest, resources, outputDirectory)` draws each glyph the manifest lists, from a pack or Minecraft font sheet or from the Unifont bitmap the manifest holds, and writes `<asset identity>-glyph.png` at two pixels per game unit with nearest-neighbour scaling. A pack glyph is its doubled cell; a Minecraft or Unifont glyph is trimmed to its ink with half a unit each side and framed on the pack glyphs' middle line. A sheet cell that would scale by more than 8 fails. Changing these framing rules requires bumping `GLYPH_FRAME_REVISION` in `packages/importer/src/manifest.ts`, which renames the framed glyphs. It only crops and scales, so glyph ids leave out the renderer descriptor, and the export draws the glyphs without the cache, after the icons are copied. The export adds Unifont's recorded pin and the committed `LICENSE.unifont` to the notices; Unifont itself is never downloaded here.

## Cached builds and publication

`buildIcons(manifest, { cacheRoot, publicationRoot })` validates the full manifest before I/O, obtains its exact official Minecraft and Hypixel archives, and returns the selected generation directory, checked output metadata, cache hit/miss counts and original source notices. Remote-head/no-picture-only manifests need no downloads. The build never requests skin pixels or invents fallbacks for acquisition/rendering failures.

Archive acquisition allows at most two concurrent downloads, three attempts per source and 120 seconds per attempt including the streamed body. Each archive is limited to 64 MiB compressed bytes. Transport errors, timeouts, HTTP 408/429 and 5xx retry after 250 ms and one second; redirects, other HTTP failures, fresh hash mismatches, malformed archives and missing notices fail immediately. Optional dependencies inject transport/pointer replacement or shorten these finite limits for tests.

`cacheRoot/sources` holds archives named by source kind and SHA-1; every use rechecks the hash, archive paths/resource limits and original notice. A corrupt archive receives one bounded reacquisition sequence. `cacheRoot/assets/<asset identity>` holds PNGs and an `outputs.json` descriptor. A hit requires the exact expected filenames, dimensions, byte hashes and full PNG decoding. Changed source, recipe or renderer identities cannot hit stale outputs. Missing or corrupt outputs regenerate once. The renderer descriptor is checked even on warm builds.

The build copies verified cache bytes into its own staging directory beneath `publicationRoot`, checks every staged PNG and exact set membership, then renames the directory to an immutable UUID generation. It selects that completed set by atomically replacing the regular file `publicationRoot/current.json` with `{ "generation": "<UUID>" }`. Each generation's `outputs.json` records its manifest digest and checked outputs. Consumers read the pointer once and use that generation for the whole operation. Failures preserve the previously selected pointer and bytes; cache repair cannot mutate published files.

Managed roots and descendants must be regular directories/files without symlink or junction redirection. Publication requires a trusted single-writer root on a filesystem supporting sibling atomic rename. It does not promise power-loss durability or protection against hostile concurrent filesystem changes. Old complete sets remain available; cleanup removes only staging/temporary files created by that invocation. A failed pointer replacement can leave an unselected complete generation. Retention and packaging are the caller's responsibility.

## Checks

`pnpm test:textures` runs every `*.test.ts` here with `node:test`, as part of `pnpm check`, and `pnpm typecheck` covers this package with the rest of the workspace. The tests use original synthetic images and need no network. They compare output pixels, geometry gaps, alpha, identity destinations and repeatability.

The golden list, `golden-pixels.txt`, holds the size and decoded-pixel SHA-256 of every exported PNG, and `golden.ts` checks an export against it or re-records it. `pnpm textures --check` runs the check on a real export of the pinned sources, as the Icons workflow does on Linux x64, Linux arm64 and Windows x64. `pnpm textures --record` re-records the list, and refuses new pixels under a file name the list already holds.

## Development builds

Run `pnpm textures` from the repository root after `pnpm install`. `export-cli.ts` passes its arguments to `runAssets` in `host.ts`, which exports with the data in `packages/core/data` and the cache under `emerald-icons/` in the system temporary directory, into a staging directory inside the public root, and then installs.

`pnpm textures --jar <pinned-client.jar>` supplies an optional bounded, verified acquisition seed without changing the original file. `--out <public-root>` selects the parent of `generated-icons` and `asset-notices`; old `/textures` destinations are rejected. The installer retires the previous owned `textures` directory. Generation/export failures preserve the installed public set. If installation itself fails, the error names the retained recovery directory. Installation replaces the two current directories and restores the retired textures if installation fails and preserves other public files. `--check` and `--record` compare the export with `golden-pixels.txt`, or re-record it, before anything is installed.

The shared export interface reads only `icon-manifest.json` (`ICON_MANIFEST_FILE` in `packages/importer/src/manifest.ts`) and the notice files, never the snapshot. It validates the manifest on its own, since the import checks that the manifest agrees with the snapshot before writing either. It calls `buildIcons`, decodes the copied generated set, and checks each committed source notice as its `check` in `DATA_SOURCES` (`packages/importer/src/data-sources.ts`) requires: Minecraft's and Hypixel's must equal the acquired archives' notices, and the rest must not be blank. The output holds finished PNGs and `asset-notices/index.txt`; archives, output descriptors, the cache and publication history stay out of it. Head skins are never acquired by this pipeline.

Use `pnpm items:import` only for a deliberate source refresh. Review changed original licences/credit before generating; changed notices fail export until that review is recorded in the committed source notice files. Source, recipe and renderer revision changes give new asset identities. See [Item catalog](../../docs/ITEMS.md) for the refresh and [Item icons and glyphs](../../docs/ICONS.md) for asset generation.
