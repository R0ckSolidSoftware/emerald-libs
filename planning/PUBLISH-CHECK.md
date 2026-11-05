# Publish check

Nothing in this repository is published yet. Settle every item below before the first library version is released, and add to the list whenever something is deferred until publishing.

## Licensing and notices

- [ ] Add a licence for Emerald itself. The repository root has none; only the data sources' licences exist, under `packages/core/data/`.
- [ ] Confirm the item snapshot may be redistributed in a package, under the NEU, SkyShards, Hypixel, Minecraft and Unifont terms, and that each `LICENSE*` file travels with it.
- [ ] Keep generated icons and upstream pixels out of every published package. They are build output and never enter Git.

## Packaging

- [x] Ship JavaScript and type declarations. Node refuses to strip types from files under `node_modules`, so neither package can ship raw `.ts`. `@emerald/core` ships ESM and declarations in `dist/`, named by its `publishConfig.exports`. `@emerald/cli` ships one bundle, `dist/main.mjs`, behind its `emerald` bin; it has no importable API, so no declarations.
- [x] Include `data/` in `@emerald/core`'s published files. Its `files` field lists the snapshot, its meta file and the `LICENSE*` notices, and the loader entry's `COMMITTED_DATA_DIRECTORY`, which the `emerald` CLI loads by default, finds them through `@emerald/core/package.json`.
- [x] Keep `data/icon-manifest.json` (2.75 MB) out of `@emerald/core`'s published files, even if the snapshot ships in the package. It is a build input for the importer and the texture addon, not something the library reads.
- [ ] Decide whether `COMMITTED_DATA_DIRECTORY` should resolve lazily. It resolves `@emerald/core/package.json` while `@emerald/core/loader` evaluates, so a consumer that bundles the loader without installing the package fails on import, even when it only loads its own snapshots. Making it lazy turns the exported constant into a function, which is a breaking change once the package is published.
- [ ] Publish with pnpm, not npm. Only pnpm substitutes `publishConfig.exports` for `exports` when packing, so `npm publish` would ship `exports` that name `@emerald/core`'s `.ts` sources. Only pnpm also rewrites `@emerald/cli`'s `workspace:*` dependency on the core to a version.
- [ ] Remove `private: true` from the packages that are released, set their versions, and claim the `@emerald` npm scope.
- [ ] Audit `@emerald/core`'s main-entry surface, before Emerald moves onto the core queries, since that turns an accidental export into a real dependency. `index.ts` re-exports most modules with `export *`, so helpers that exist only for sibling modules, such as `tagOf`, `familyTags`, `parseVariantWord` and `packStatSymbols`, are public; list those modules by name or move the helpers. Export the types public signatures use: `ItemCatalog.shardOf` returns `ShardOrigins`, which `fusion.ts` keeps off the entry.
- [ ] Decide the supported Node range. `engines` pins `>=26.12.1 <27`, which suits an app more than a library.

## Icons

- [ ] Publish the icon export. The Icons workflow (`.github/workflows/icons.yml`) builds and checks it but pushes nothing. Once the repository is in the `R0ckSolidSoftware` organisation, have the workflow push the export to the organisation's private registry as an image tagged with `@emerald/core`'s version, so Emerald can copy the icons instead of rendering them.
- [ ] Host the qualified renderer image in the organisation's registry and pull it by digest, instead of rebuilding it. A cold build fetches pinned packages from `snapshot.debian.org`, which is often unavailable (503 "No healthy backends"), so a fresh machine, or a CI run whose renderer cache was evicted, can't export icons until it recovers. Changing `renderer.Dockerfile` to work around that would requalify the renderer. The launcher's identity check stays as it is. Check first that a registry round trip keeps the pinned ids: classic Docker reports the configuration digest, which survives a push, but containerd reports the manifest digest, which a push may change; pin the registry's manifest if it does.

## Documentation

- [ ] Write a README for each released package: what it answers, its entry points, and how to load the snapshot.
