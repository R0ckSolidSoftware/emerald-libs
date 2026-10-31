# Publish check

Nothing in this repository is published yet. Settle every item below before the first library version is released, and add to the list whenever something is deferred until publishing.

## Licensing and notices

- [ ] Add a licence for GRIND itself. The repository root has none; only the data sources' licences exist, under `packages/core/data/`.
- [ ] Rewrite the asset notices (the `index.txt` lines). The fixed lines in `packages/textures/export.ts` still name Emerald as the product and link Emerald's issue tracker as the contact; each data source's heading and credit lines live in `packages/importer/src/data-sources.ts`.
- [ ] Confirm the item snapshot may be redistributed in a package, under the NEU, SkyShards, Hypixel, Minecraft and Unifont terms, and that each `LICENSE*` file travels with it.
- [ ] Keep generated icons and upstream pixels out of every published package. They are build output and never enter Git.

## Packaging

- [ ] Ship JavaScript and type declarations, or decide not to. The packages export raw `.ts`, and Node refuses to strip types from files under `node_modules`, so an installed copy fails to load today. A `link:` dependency works only because it resolves outside `node_modules`.
- [ ] Include `data/` in `@grind/core`'s published files if the snapshot ships with it. Its `files` field lists only `src`. The loader entry's `COMMITTED_DATA_DIRECTORY`, which the `grind` CLI loads by default, points there; if the snapshot does not ship, remove that export or have it name where the snapshot does live.
- [ ] Keep `data/icon-manifest.json` (2.75 MB) out of `@grind/core`'s published files, even if the snapshot ships in the package. It is a build input for the importer and the texture addon, not something the library reads.
- [ ] Remove `private: true` from the packages that are released, set their versions, and claim the `@grind` npm scope.
- [ ] Audit `@grind/core`'s main-entry surface, before Emerald moves onto the core queries, since that turns an accidental export into a real dependency. `index.ts` re-exports most modules with `export *`, so helpers that exist only for sibling modules, such as `tagOf`, `familyTags`, `parseVariantWord` and `packStatSymbols`, are public; list those modules by name or move the helpers. Export the types public signatures use: `ItemCatalog.shardOf` returns `ShardOrigins`, which `fusion.ts` keeps off the entry.
- [ ] Decide the supported Node range. `engines` pins `>=26.12.1 <27`, which suits an app more than a library.

## Texture addon

- [ ] Decide whether to rename `packages/textures/package.json` (`emerald-renderer-qualification`). The renderer image is built from that file, so renaming it means requalifying the renderer and updating `QUALIFIED_RENDERER_IMAGE`.
- [ ] Rename the renderer's internal resource namespace `emerald_icons` in `packages/textures/render.ts`, together with the requalification above, if one happens.
- [ ] Decide whether the launcher keeps its `image` command. It builds a consumer's application image and has no use inside this repository.

## Documentation

- [ ] Write a README for each released package: what it answers, its entry points, and how to load the snapshot.
