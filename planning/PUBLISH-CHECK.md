# Publish check

Nothing in this repository is published yet. Settle every item below before the first library version is released, and add to the list whenever something is deferred until publishing.

## Licensing and notices

- [ ] Add a licence for Emerald itself. The repository root has none; only the data sources' licences exist, under `packages/core/data/`.
- [ ] Confirm the item snapshot may be redistributed in a package, under the NEU, SkyShards, Hypixel, Minecraft and Unifont terms, and that each `LICENSE*` file travels with it.
- [ ] Keep generated icons and upstream pixels out of every published package. They are build output and never enter Git.

## Packaging

- [x] Ship JavaScript and type declarations. Node refuses to strip types from files under `node_modules`, so neither package can ship raw `.ts`. `@emerald/core` ships ESM and declarations in `dist/`, named by its `publishConfig.exports`. `@emerald/cli` ships one bundle, `dist/main.mjs`, behind its `emerald` bin; it has no importable API, so no declarations.
- [x] Include `data/` in `@emerald/core`'s published files. Its `files` field lists the snapshot, its meta file and the `LICENSE*` notices, and the loader entry's `committedDataDirectory()`, which the `emerald` CLI loads by default, finds them through `@emerald/core/package.json`.
- [x] Keep `data/icon-manifest.json` (2.75 MB) out of `@emerald/core`'s published files, even if the snapshot ships in the package. It is a build input for the importer and the texture addon, not something the library reads.
- [x] Resolve the committed data directory lazily. The loader entry exports `committedDataDirectory()`, which resolves `@emerald/core/package.json` only when called. As an exported constant it resolved while the entry was imported, so a bundle that inlined the loader and loaded a snapshot of its own failed on import wherever `@emerald/core` wasn't installed, such as a server image that copies its snapshot beside the bundle. A test imports the entry with the package lookup made to throw.
- [ ] Publish with pnpm, not npm. Only pnpm substitutes `publishConfig.exports` for `exports` when packing, so `npm publish` would ship `exports` that name `@emerald/core`'s `.ts` sources. Only pnpm also rewrites `@emerald/cli`'s `workspace:*` dependency on the core to a version.
- [ ] Remove `private: true` from the packages that are released, set their versions, and claim the `@emerald` npm scope.
- [x] Audit `@emerald/core`'s main-entry surface, before Emerald moves onto the core queries, since that turns an accidental export into a real dependency. Every schema and type is public, as are the functions a consumer calls; helpers that exist only for sibling modules, such as `tagOf`, `familyTags`, `parseVariantWord` and `packStatSymbols`, are not. `index.ts` re-exports with `export *` only modules whose every export is public, and lists the others by name.
- [x] Declare `"engines": { "node": ">=26" }` in each published package. Node 26 is the supported baseline and the active LTS line; CI runs the development pin, Node 26.12.1. There is no upper bound, because a ceiling only blocks newer Node. Widening the range later, for example to 24, is not a breaking change, but narrowing it would be. The root `package.json`'s `engines` and `.node-version` pin the workspace's development Node and are never published.

## Icons

- [x] Publish the icon export. The Icons workflow (`.github/workflows/icons.yml`) pushes it from `dev` to the organisation's private registry as `ghcr.io/r0cksolidsoftware/emerald-icons`, an image that holds only `generated-icons/` and `asset-notices/`, so Emerald can copy the icons instead of rendering them. `docs/ICONS.md` describes it.
- [ ] Also tag the icon image with `@emerald/core`'s version once versions are set. Until then every version is `0.0.0`, so the image is tagged with its commit and `dev`, and Emerald pins it by digest.

## Documentation

- [ ] Write a README for each released package: what it answers, its entry points, and how to load the snapshot.
