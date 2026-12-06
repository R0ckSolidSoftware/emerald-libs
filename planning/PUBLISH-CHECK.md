# Publish check

0.1.0 of `@r0cksolid/emerald-core` and `@r0cksolid/emerald-cli` was published by hand. Settle every item below before the first release through the Release workflow, and add to the list whenever something is deferred until a release.

## Licensing and notices

- [x] License Emerald's own code under MIT, held by R0ck Solid Software, in the root `LICENSE`. pnpm packs it into a package that has no licence file of its own, but `@r0cksolid/emerald-core`'s `data/LICENSE` (NEU's) counts as one, so the core keeps a copy. `pnpm test:package` fails if either installed package lacks it. The licence covers this repository's code, not the snapshot's contents, which stay under their sources' terms. Switching to a copyleft licence later affects only releases after the switch.
- [x] Confirm the item snapshot may be redistributed in a package. The Hypixel pack, Minecraft and Unifont contribute no content to it, only pins (a URL and a SHA-1), content hashes of icons and glyphs, private-use code points and Minecraft skin hashes; their pixels exist only in the icon export. NEU, SkyShards and SkyShards-Greenhouse are MIT, and `files` ships each `LICENSE*` notice with the snapshot. Hypixel's collections resource contributes 88 item-to-skill pairs from its public API, which are facts. Item names and lore are Hypixel's text, transcribed by NEU, whose licence covers only its own work; the package follows the SkyBlock tooling norm of redistributing that text, as NEU's repository does, with attribution and a disclaimer of affiliation in each README.
- [x] Keep generated icons and upstream pixels out of every published package. They are build output and never enter Git. The 0.3.0 tarballs hold only `dist/`, `package.json`, the README and licences, and the core's snapshot and its meta file: no PNGs.

## Packaging

- [x] Ship JavaScript and type declarations. Node refuses to strip types from files under `node_modules`, so neither package can ship raw `.ts`. `@r0cksolid/emerald-core` ships ESM and declarations in `dist/`, named by its `publishConfig.exports`. `@r0cksolid/emerald-cli` ships one bundle, `dist/main.mjs`, behind its `emerald` bin; it has no importable API, so no declarations.
- [x] Include `data/` in `@r0cksolid/emerald-core`'s published files. Its `files` field lists the snapshot, its meta file and the `LICENSE*` notices, and the loader entry's `committedDataDirectory()`, which the `emerald` CLI loads by default, finds them through `@r0cksolid/emerald-core/package.json`.
- [x] Keep `data/icon-manifest.json` (2.75 MB) out of `@r0cksolid/emerald-core`'s published files, even if the snapshot ships in the package. It is a build input for the importer and the texture addon, not something the library reads.
- [x] Resolve the committed data directory lazily. The loader entry exports `committedDataDirectory()`, which resolves `@r0cksolid/emerald-core/package.json` only when called. As an exported constant it resolved while the entry was imported, so a bundle that inlined the loader and loaded a snapshot of its own failed on import wherever `@r0cksolid/emerald-core` wasn't installed, such as a server image that copies its snapshot beside the bundle. A test imports the entry with the package lookup made to throw.
- [x] Pack with pnpm. Only pnpm substitutes `publishConfig.exports` for `exports` when packing, so `npm publish` in a package's directory would ship `exports` that name `@r0cksolid/emerald-core`'s `.ts` sources. Only pnpm also rewrites `@r0cksolid/emerald-cli`'s `workspace:*` dependency on the core to a version. The Release workflow (`.github/workflows/release.yml`) packs both packages with pnpm and publishes the tarballs with npm, through trusted publishing, when a version tag is pushed on `dev`. `docs/DEVELOPMENT.md` describes a release and the first one.
- [x] Remove `private: true` from the released packages and set their version, 0.1.0 for both. Each declares its repository, which trusted publishing matches against the workflow, and public access. The `@r0cksolid` npm organisation publishes them.
- [x] Release 0.1.1 through the Release workflow, the first publish through each package's trusted publisher. 0.1.0 was published by hand and its `v0.1.0` tag pushed, and both trusted publishers are configured, as `docs/DEVELOPMENT.md` describes.
- [x] Audit `@r0cksolid/emerald-core`'s main-entry surface, before Emerald moves onto the core queries, since that turns an accidental export into a real dependency. Every schema and type is public, as are the functions a consumer calls; helpers that exist only for sibling modules, such as `tagOf`, `familyTags`, `parseVariantWord` and `packStatSymbols`, are not. `index.ts` lists every public name.
- [x] Declare `"engines": { "node": ">=26" }` in each published package. Node 26 is the supported baseline and the active LTS line; CI runs the development pin, Node 26.12.1. There is no upper bound, because a ceiling only blocks newer Node. Widening the range later, for example to 24, is not a breaking change, but narrowing it would be. The root `package.json`'s `engines` and `.node-version` pin the workspace's development Node and are never published.

## Icons

- [x] Publish the icon export. The Icons workflow (`.github/workflows/icons.yml`) pushes it from `dev` to the organisation's private registry as `ghcr.io/r0cksolidsoftware/emerald-icons`, an image that holds only `generated-icons/` and `asset-notices/`, so Emerald can copy the icons instead of rendering them. `docs/ICONS.md` describes it.
- [x] Also tag the icon image with `@r0cksolid/emerald-core`'s version. After a version tag such as `v0.1.0` passes its checks and the packages are on npm, the Release workflow calls the Icons workflow, which publishes the image tagged with its commit and `0.1.0`. A tag starts no other workflow, so an invalid tag publishes nothing. Emerald still pins it by digest.

## Greenhouse

- [ ] Confirm in game that a mutation's requirements count the 8 slots around it, not only the 4 orthogonal ones. `greenhouseLayout` and `ringSlots` assume the 8-way ring, as SkyShards-Greenhouse and the wiki do, but the patch notes say only "surrounded". Print a 4-requirement mutation's layout with `emerald greenhouse`, such as Duskbloom's, and compare it with the Carpenter's layout preview. If only the 4 orthogonal slots count, change `ringSlots` and the ring section of `docs/GREENHOUSE.md`.

## Documentation

- [x] Write a README for each released package: what it answers, its entry points, and how to load the snapshot.
- [x] Credit every data source in `@r0cksolid/emerald-core`'s README, Hypixel's collections resource included, since it has no `LICENSE*` notice. State in each README that the package is not affiliated with or endorsed by Hypixel or Mojang, and that it is not an official Minecraft product.

## Releases

- [x] Release both packages as 0.2.0, not a patch, because the core's API breaks: ways gain a required `evidence` field and `isListedWay` is gone, the snapshot format moves to version 11, `ItemCatalog` gains required members, and `createItemCatalog`'s `glyphSizes` must include the digits. The v0.2.0 GitHub Release names each break and what a caller does about it.
- [x] Release both packages as 0.3.0, not a patch, because the core's API breaks again: the snapshot format moves to version 13, `itemWays` returns one list and `listWays` is gone, `WaySchema` has one listed-source arm per Obtain group, a plan step's way is a `StepWay`, `FusionOption` gains `planned` and renames `inputAmount` to `amount`, and `ItemCatalog` gains required `npcOf` and `sharesName`. The CLI's text output changes throughout, while `--json` follows the core. The v0.3.0 GitHub Release names each change and what a caller does about it.
- [ ] Release both packages as 0.4.0, not a patch, because the snapshot moves to NEU's mob revamp and the core's API breaks with it. Name each change and what a caller does about it in the v0.4.0 GitHub Release:
  - The snapshot format moves to version 14. A snapshot written by 0.3.0's importer no longer loads. Load the packaged one, or import a new one with a default `pnpm items:import`; `--recorded` would replay the NEU revision a 0.3.0 meta records, from before the mob revamp, and the current importer is not built for those files.
  - A drop's chance gains an `unknown` kind for a drop NEU gives no odds for, and a `raw` chance's text is never empty. A caller that switches on the kind handles the new arm.
  - `MobKind` loses `Animal`, `Pest` and `Mythological Creature`, and gains `Creature`, `Event Monster`, `Event Creature` and `Event Sea Creature`, NEU's new suffixes. The old kinds don't map one to one onto types. Mythological Creatures are now `Event Monster`s of type `Mythological`, and Pests are `Creature`s of type `Pest`. Animals are `Creature`s whose types vary: Cow is `Animal`, but Cod and Salmon are `Aquatic` and `Woodland`. A caller that matched on a removed kind picks the new kind or type for each case.
  - A mob's summary gains `mobTypes`, read from its lore: absent when the lore has no type line, empty when it says `None!`. The `Mob Type` and `Mob Types` lines are no longer stat keys.
  - The `salts` hunting kind is gone; those lines read as `charm`.
  - A drop source's mob gains `islandId` beside `island`. This is an addition.
  - A Mythological mob's requirements no longer include a `<Rarity> Griffin: X%` line, because NEU no longer states it.
  - The CLI's mob pages no longer show health, because NEU no longer states it.
  - NEU renamed or removed item ids that a caller may have stored: most `_ANIMAL` and some `_MONSTER` mob ids became `_CREATURE` (`COW_ANIMAL` is `COW_CREATURE`), the `PEST_*_MONSTER` ids became `*_CREATURE` (`PEST_RAT_MONSTER` is `RAT_CREATURE`), `LOOTING;1`–`LOOTING;5` became `LOOTING_NEW;1`–`LOOTING_NEW;7`, and `SUNDER;1`–`SUNDER;6` are gone. A caller maps or drops the ids it stored.
