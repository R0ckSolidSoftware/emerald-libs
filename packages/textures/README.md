# Finished inventory icon generator

`@r0cksolid/emerald-textures` draws the item icons and glyphs. It draws with TypeScript that Node runs directly, and its only dependency is `fflate`, pinned by the root lockfile. This README describes the package's interfaces, its pixel code, its cache and what a build publishes. [Item icons and glyphs](../../docs/ICONS.md) describes the pipeline it serves: what `pnpm textures` reads and installs, its flags, the golden list and when a revision is bumped.

`generateIcons(manifest, resources, outputDirectory)` validates an icon manifest, writes transparent PNGs for each deduplicated recipe in it, and returns their asset identities, relative filenames and dimensions. Remote-head and no-picture mappings produce no output and read no pixels.

Sprites keep their native dimensions. Each layer is its texture's first animation frame; a fixed tint multiplies RGB while preserving alpha, and the layers compose in order with source-over. Models are drawn by `rasterise` in `raster.ts` at each of the renderer's model sizes. Multiple recipe parts compose in their recorded order. Each image stays decoded until it is encoded, once, as its file. [Rendering](../../docs/ICONS.md#rendering) describes what the rasteriser draws and why its pixels are the same on every platform.

Outputs are named by the filename contract in `packages/core/src/icon-path.ts`, which a snapshot's display icons also follow ([Display contract](../../docs/ICONS.md#display-contract)). Only recipes referenced by the manifest can produce an output. Source models, face UVs, GUI transforms, tints and declared atlas membership come from the manifest; the generator does not select catalogue branches or add entity rendering.

## Pixel code

- `png.ts`: `decodePng` and `encodePng`, the PNG codec on `fflate`. `decodePng` reads the colour types and bit depths its doc comment lists, refuses every other form, and checks an image's size against `MAX_PIXELS` before inflating it. `encodePng` writes unfiltered RGBA8 through `fflate`'s deflate rather than Node's zlib, whose output may vary between CPUs, so one image gives the same bytes on every platform.
- `image-ops.ts`: crops a texture to its first animation frame, tints and stacks sprite layers with source-over compositing, and crops, trims, scales and pads glyphs.
- `raster.ts`: `rasterise(part, textures, size)` draws a model part, lit as [Rendering](../../docs/ICONS.md#rendering) describes: cuboid elements with a rotation about x, y or z and its optional rescale, per-face UVs and UV rotation, fixed tints, nearest-neighbour sampling, back-face culling and a depth test, under an orthographic camera and the model's GUI transform. Rotations take their sine and cosine from `sinCos`.

Generation, the build and the export validate a manifest with `validateForRenderer` in `generate.ts` in place of `validateManifest`, so they hold it to the renderer descriptor that [Build manifest](../../docs/ICONS.md#build-manifest) describes. [Revisions and the golden list](../../docs/ICONS.md#revisions-and-the-golden-list) says when a change to this code needs a revision bump.

The source reader must already contain verified official archives matching the manifest pins. The generator decodes every texture with `decodePng`, which refuses malformed, unsupported and oversized PNGs; acquisition and archive verification belong to its caller. Missing or malformed textures fail generation. Source archives, raw textures and finished upstream PNGs stay outside Git.

The low-level generator writes to the caller's output directory. Use `buildIcons`, below, to acquire, cache and publish a complete set.

`writeGlyphs(manifest, resources, outputDirectory)` draws each glyph and digit the manifest lists, from a pack or Minecraft font sheet in `resources` or from the Unifont bitmap the manifest holds, writes each one's PNG, and returns the written filenames. [Glyphs](../../docs/ICONS.md#glyphs) gives the scaling and framing rules and when the glyph revision is bumped.

## Cached builds and publication

`buildIcons(manifest, { cacheRoot, publicationRoot }, dependencies)` validates the full manifest before I/O, obtains its exact official Minecraft and Hypixel archives, and returns the selected generation's id and directory, the checked output metadata, how many recipes it reused from the cache and how many it generated, and the acquired archives with their original notices. A manifest with only remote-head and no-picture mappings needs no downloads, and its build returns no archives. The build never requests skin pixels or invents fallbacks for acquisition or rendering failures.

`acquireSources` in `acquire.ts` downloads the two archives at once, each within the limits of `DOWNLOAD_POLICY` beside it, and `download` there decides which failures are retried. The optional `dependencies` replace the transport and the pointer replacement, or lower those limits for tests.

`runAssets` keeps the cache under `emerald-icons/` in the system temporary directory, beside the importer's caches; delete it for a cold run. `cacheRoot/sources` holds archives named by source kind and SHA-1; every use rechecks the hash, archive paths, resource limits and original notice. A corrupt archive receives one bounded reacquisition sequence. `cacheRoot/assets/<asset identity>` holds PNGs and an `outputs.json` descriptor. A hit requires the exact expected filenames, dimensions, byte hashes and full PNG decoding. Changed source, recipe or renderer identities cannot hit stale outputs. Missing or corrupt outputs regenerate once. The renderer descriptor is checked even on warm builds. Glyphs skip the cache: the export draws them on every run, after copying the icons.

The build copies verified cache bytes into its own staging directory beneath `publicationRoot`, checks every staged PNG and exact set membership, then renames the directory to an immutable UUID generation. It selects that completed set by atomically replacing the regular file `publicationRoot/current.json` with `{"generation":"<UUID>"}`. Each generation's `outputs.json` records its manifest digest and checked outputs. A reader of the publication root reads the pointer once and uses that generation for the whole operation; the export instead uses the directory `buildIcons` returns. Failures preserve the previously selected pointer and bytes; cache repair cannot mutate published files.

Managed roots and descendants must be regular directories and files without symlink or junction redirection. Publication requires a trusted single-writer root on a filesystem supporting sibling atomic rename. It does not promise power-loss durability or protection against hostile concurrent filesystem changes. Old complete sets remain available; cleanup removes only staging and temporary files created by that invocation. A failed pointer replacement can leave an unselected complete generation. Retention and packaging are the caller's responsibility: `runAssets` publishes into its temporary working directory, which it removes unless installation fails.

## Export

`exportAssets(locations, dependencies)`, which `runAssets` calls, writes a complete export into an empty `outputRoot`. It reads `icon-manifest.json` and the notice files from `dataDirectory`, checks an optional `jarSeed` and copies it into `cacheRoot/sources` as the pinned client jar, and calls `buildIcons`. It copies the selected generation into `generated-icons/` and decodes the copies, draws the glyphs beside them, and writes `asset-notices/index.txt`. Archives, output descriptors, the cache and publication history stay out of the output. [Asset generation](../../docs/ICONS.md#asset-generation) says which notices it checks and how `pnpm textures` installs the output.
