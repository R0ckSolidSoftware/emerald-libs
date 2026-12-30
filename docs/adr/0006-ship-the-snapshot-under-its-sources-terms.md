# 0006. Ship the item snapshot under its sources' terms

- **Status:** Proposed
- **Date:** 2026-12-05

## Context

`@r0cksolid/emerald-core` ships its item snapshot in `data/`, so a caller loads the catalog without running an import of its own. The repository's code is MIT, held by R0ck Solid Software, in the root `LICENSE`. The snapshot is not R0ck Solid Software's work: the importer derives it from the sources `DATA_SOURCES` lists in `packages/importer/src/data-sources.ts` and from Hypixel's collections and items resources, and the icon pipeline draws from the Hypixel resource pack, the Minecraft client jar and Unifont. Publishing the snapshot on npm redistributes whatever of those sources it contains.

The alternatives were:

- **Ship no data.** Every caller would run the importer, which is private and needs `git`, network access and the upstream sources.
- **Ship the generated icons with the snapshot.** Every package would then carry the pack's, Minecraft's and Unifont's pixels, not references to them.

## Decision

We will ship the snapshot, without icons, in the core package under its sources' terms, and the MIT licence covers only this repository's code. Each kind of content may ship for its own reason:

- **NEU, SkyShards and SkyShards-Greenhouse** are MIT. The core's `files` ship each source's `LICENSE*` notice beside the snapshot.
- **The Hypixel pack, Minecraft and Unifont** contribute no content to the snapshot. It holds only their pins (a URL and a SHA-1), content hashes of the icons and glyphs drawn from them, private-use code points and Minecraft skin hashes. Their pixels exist only in the icon export, which never enters Git or a package.
- **Hypixel's collections and items resources** contribute facts from Hypixel's public API: item-to-skill pairs from the collections resource, and from the items resource only the skill XP an item earns per action. Neither has a notice, so the core's README credits both.
- **The Hypixel SkyBlock Wiki** is under CC BY-NC-SA 3.0, which allows sharing adapted material with attribution, for non-commercial purposes and under the same licence. The snapshot takes facts from its pages, such as the level enchanted books combine up to. Whether bare facts are adapted material is arguable, so the package treats them as such: `data/LICENSE.wiki` credits the wiki, states its terms and lists the records they apply to. A user who can't accept those terms can leave out those records.
- **Item names and lore** are Hypixel's text, transcribed by NEU, whose licence covers only its own work. The package redistributes that text as the SkyBlock tooling ecosystem does, NEU's own repository included, with attribution and a disclaimer of affiliation in each package's README.

## Consequences

- The records adapted from the wiki may not be used commercially, and must be shared alike. The code and the other records are not affected.
- The core's `license` field is `MIT AND CC-BY-NC-SA-3.0`, so a tool that reads only that field sees both terms. The CLI's stays `MIT`: its package holds no snapshot and loads the core's as a dependency.
- A new source needs an entry in `DATA_SOURCES` with its notice, or a credit in the core's README when it has none, and a check that the snapshot takes from it only what its terms allow.
- The redistribution of Hypixel's text rests on that ecosystem norm, not on a licence from Hypixel.
- The core keeps its own copy of the root `LICENSE`. pnpm packs the root licence only into a package with no licence file of its own, and the core's `data/LICENSE`, which is NEU's, counts as one. `pnpm test:package` fails if either installed package lacks the root `LICENSE`.
- Switching the code to a copyleft licence later would affect only releases after the switch.
