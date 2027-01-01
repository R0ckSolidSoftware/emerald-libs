# 0009. Give each module an entry of its own in one package

- **Status:** Accepted
- **Date:** 2027-01-01

## Context

`@r0cksolid/emerald-core` had one main entry and kept every record in one data file. Every feature, from the item search to the Greenhouse, was a flat function or a lookup on one catalog, over one `snapshot.json`. A page that lists attribute shards therefore loaded every item's lore, and importing any function built every schema ([ADR 0008](0008-define-the-schemas-in-zod.md) measured what that costs). The package build also read each item's category and name out of its lore and recorded where each record sits in the file, so that the loader could read single items without parsing it whole.

The features themselves are mostly independent: each reads its own records, and only a few queries, such as the ways to get an item, combine them.

The alternatives considered:

- **A package per module.** Each could be released on its own, but they share ids, rarities, costs and one import of the same sources. A consumer would have to keep all their versions in step, and a change to a shared type would be a release of them all.
- **One entry, with the code split inside.** A bundler can leave out unused lookups, but nothing shows a caller which data a lookup needs, and the data stays one file.
- **Deriving the smaller files when the package is built.** The workspace runs from its sources, so it would need a build first, and the data would have two formats.

## Decision

We will keep one package and give each module its own directory, entry and data file, such as `@r0cksolid/emerald-core/shards` and `@r0cksolid/emerald-core/data/shards.json`. A module imports only its own files and `shared/`, and lint enforces it. What combines modules stays in the main entry, which builds a catalog with one group of lookups per module, and a plan to make an item has the entry `/plan` on top of that.

A module's schemas are in a file that its lookups import only types from, so code that looks things up can leave Zod out.

The importer writes the data files, decides everything they state, and checks the rules within and between them. The core trusts its records and checks none of those rules again. The loader reads only the files the package ships. It tells them by the SHA-256 the build recorded, so the built loader holds no schema; this replaces the bundled validators of ADR 0008.

The icons are a package of their own, `@r0cksolid/emerald-icons`, because they are drawn from sources with terms of their own, need images that each consumer exports, and are of no use to most code that reads the core.

## Consequences

- A consumer pays for what it imports. Bundled for a browser and gzipped, `createShards` is 1.6 KB without Zod, and `shards.json` is 13 KB, where `items.json` is about 150 KB and `lore.json` 445 KB. The catalog with `itemWays` is 15 KB, also without Zod. A schema brings Zod in: `ShardsDataSchema` alone is 26 KB.
- A search reads only `items.json`, and only the interactive mode, which checks its quest file, loads Zod. Ways and plans read eight or nine files, and took about 8 ms longer than when the build recorded positions in one file, on a Windows machine with Node 26. Dropping those positions is worth that: they needed a second way of reading records, and a proof that both gave the same answers.
- Node code that imports a module's entry still builds that module's schemas.
- `loadItemCatalog` is synchronous and takes no directory. A consumer with other data checks it with the schemas and passes it to `createItemCatalog`, which doesn't check it, so records that break a rule give wrong answers rather than an error.
- A missing or changed file fails the first lookup that needs it, not the load.
- A new topic is a new directory, data file and entry. A query that needs two modules belongs in the main entry, never in either of them.
- Every module is released together, so a breaking change to one is a breaking release for all.
