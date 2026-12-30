# 0007. Bundle TypeBox into the built core

- **Status:** Proposed
- **Date:** 2026-12-30

## Context

`@r0cksolid/emerald-core` exports TypeBox schemas beside its types, and a consumer composes them into its own schemas. The built package therefore imported TypeBox as an ordinary dependency, so that both could share one copy.

TypeBox ships as hundreds of small module files, and Node resolves and reads each one. That was most of the cost of importing the core's main entry: on one Windows machine with Node 26, the import took a median of 257 ms with the installed copy and 53 ms with TypeBox bundled in. Every process that imports the main entry pays it again. The `emerald` command already bundled TypeBox for the same reason.

Sharing one copy is not needed for composing schemas. A TypeBox 1.x schema is a plain object whose kind is a string property, with no class or symbol that ties it to the copy that built it. Every schema the core exports composes, checks and compiles the same with a consumer's separate copy of the same version.

The alternatives considered:

- **Keep importing the installed copy.** One copy serves both, but every process pays for loading its files.
- **Move the schemas to an entry of their own.** Consumers that never touch a schema would skip TypeBox entirely, but every import of a schema from the main entry would break, and a consumer that does use the schemas would still pay in full.
- **Bundle the declarations too.** The core would then have no dependency, but its schemas' types would come from a second copy of TypeBox's declarations rather than the consumer's.

## Decision

We will bundle the parts of TypeBox the core runs into its built JavaScript, and leave its declarations importing `typebox`. TypeBox stays a dependency, for those declarations. The package ships TypeBox's licence in `dist/THIRD-PARTY-NOTICES.txt`, which the build writes for every package it inlines. The sources still import TypeBox as usual, so nothing changes in development.

## Consequences

- Importing the main entry reads a few files instead of hundreds, on a server as well as in a script.
- The download grows: the package's tarball went from 1,250 KB to 1,272 KB with this change. A consumer that uses TypeBox as well loads the parts the core uses twice, once from each copy.
- The bundled builders ignore a consumer's TypeBox settings. A consumer that turns on `immutableTypes` or `enumerableKind` before importing the core no longer gets frozen core schemas, or ones whose kinds are enumerable.
- A TypeBox fix reaches the core's own code only in a new release of the core, not when a consumer updates TypeBox.
- Composing across copies relies on TypeBox keeping its schema representation within 1.x. `pnpm test:package` composes an exported schema with the installed copy, but only at the version this repository pins.
