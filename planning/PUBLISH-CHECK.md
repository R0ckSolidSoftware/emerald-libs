# Publish check

Nothing in this repository is published yet. Settle every item below before the first library version is released, and add to the list whenever something is deferred until publishing.

## Licensing and notices

- [ ] Add a licence for Emerald itself. The repository root has none; only the data sources' licences exist, under `packages/core/data/`.
- [ ] Confirm the item snapshot may be redistributed in a package, under the NEU, SkyShards, Hypixel, Minecraft and Unifont terms, and that each `LICENSE*` file travels with it.
- [ ] Keep generated icons and upstream pixels out of every published package. They are build output and never enter Git.

## Packaging

- [x] Ship JavaScript and type declarations. Node refuses to strip types from files under `node_modules`, so neither package can ship raw `.ts`. `@r0cksolid/emerald-core` ships ESM and declarations in `dist/`, named by its `publishConfig.exports`. `@r0cksolid/emerald-cli` ships one bundle, `dist/main.mjs`, behind its `emerald` bin; it has no importable API, so no declarations.
- [x] Include `data/` in `@r0cksolid/emerald-core`'s published files. Its `files` field lists the snapshot, its meta file and the `LICENSE*` notices, and the loader entry's `COMMITTED_DATA_DIRECTORY`, which the `emerald` CLI loads by default, finds them through `@r0cksolid/emerald-core/package.json`.
- [x] Keep `data/icon-manifest.json` (2.75 MB) out of `@r0cksolid/emerald-core`'s published files, even if the snapshot ships in the package. It is a build input for the importer and the texture addon, not something the library reads.
- [ ] Decide whether `COMMITTED_DATA_DIRECTORY` should resolve lazily. It resolves `@r0cksolid/emerald-core/package.json` while `@r0cksolid/emerald-core/loader` evaluates, so a consumer that bundles the loader without installing the package fails on import, even when it only loads its own snapshots. Making it lazy turns the exported constant into a function, which is a breaking change once the package is published.
- [ ] Publish with pnpm, not npm. Only pnpm substitutes `publishConfig.exports` for `exports` when packing, so `npm publish` would ship `exports` that name `@r0cksolid/emerald-core`'s `.ts` sources. Only pnpm also rewrites `@r0cksolid/emerald-cli`'s `workspace:*` dependency on the core to a version.
- [ ] Remove `private: true` from the packages that are released, and set their versions. The `@r0cksolid` npm organisation, which publishes them, is claimed.
- [x] Audit `@r0cksolid/emerald-core`'s main-entry surface, before Emerald moves onto the core queries, since that turns an accidental export into a real dependency. Every schema and type is public, as are the functions a consumer calls; helpers that exist only for sibling modules, such as `tagOf`, `familyTags`, `parseVariantWord` and `packStatSymbols`, are not. `index.ts` re-exports with `export *` only modules whose every export is public, and lists the others by name.
- [ ] Decide the supported Node range. `engines` pins `>=26.12.1 <27`, which suits an app more than a library.

## Icons

- [x] Publish the icon export. The Icons workflow (`.github/workflows/icons.yml`) pushes it from `dev` to the organisation's private registry as `ghcr.io/r0cksolidsoftware/emerald-icons`, an image that holds only `generated-icons/` and `asset-notices/`, so Emerald can copy the icons instead of rendering them. `docs/ICONS.md` describes it.
- [ ] Also tag the icon image with `@r0cksolid/emerald-core`'s version once versions are set. Until then every version is `0.0.0`, so the image is tagged with its commit and `dev`, and Emerald pins it by digest.

## Documentation

- [ ] Write a README for each released package: what it answers, its entry points, and how to load the snapshot.
