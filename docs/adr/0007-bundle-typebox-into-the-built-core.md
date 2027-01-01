# 0007. Bundle TypeBox into the built core

- **Status:** Superseded by [0008](0008-define-the-schemas-in-zod.md)
- **Date:** 2026-12-30

## Context

`@r0cksolid/emerald-core` exports TypeBox schemas beside its types, and a consumer composes them into its own schemas. The built package therefore imported TypeBox as an ordinary dependency, so that both could share one copy.

TypeBox ships as hundreds of small module files, and Node resolves and reads each one. That was most of the cost of importing the core's main entry, and every process that imports it pays it again. On a quiet Windows machine with Node 26, over six runs, the import took a median of 187 ms before the change that introduced the bundle and 58 ms after it. That change also reworked how the core loads its snapshot. Measured apart, on the same machine while it was busier, two builds that differ only in the bundling took 257 ms and 53 ms, so the bundle accounts for most of the difference. The `emerald` command already bundled TypeBox for the same reason.

Sharing one copy is not needed for composing schemas. A TypeBox 1.x schema is a plain object whose kind is a string property, with no class or symbol that ties it to the copy that built it. Every schema the core exports composes, checks and compiles the same with a consumer's separate copy of the same version.

The alternatives considered:

- **Keep importing the installed copy.** One copy serves both, but every process pays for loading its files.
- **Move the schemas to an entry of their own.** Consumers that never touch a schema would skip TypeBox entirely, but every import of a schema from the main entry would break, and a consumer that does use the schemas would still pay in full.
- **Bundle the declarations too.** The core would then need the installed copy only to validate a snapshot of the caller's own, but its schemas' types would come from a second copy of TypeBox's declarations rather than the consumer's.

## Decision

We will bundle TypeBox's main entry, `typebox`, which builds the core's schemas, into the built JavaScript. Two things still import the installed copy, so TypeBox stays a dependency: the declarations, and the loader's validators. The validators import `typebox/compile` only when they first check a snapshot other than the shipped one, which the build has already checked, so neither importing the core nor loading the shipped snapshot reads the installed copy. The package ships TypeBox's licence in `dist/THIRD-PARTY-NOTICES.txt`, which the build writes for every package it inlines. The sources still import TypeBox as usual, so nothing changes in development.

## Consequences

- Importing the main entry reads a few files instead of hundreds, on a server as well as in a script. A process that loads a snapshot of its own still reads the installed copy's files, once.
- The download grows: the bundling alone took the package's tarball from 1,250 KB to 1,272 KB. A consumer that uses TypeBox as well loads the parts the core uses twice, once from each copy.
- The bundled builders ignore a consumer's TypeBox settings. A consumer that turns on `immutableTypes` or `enumerableKind` before importing the core no longer gets frozen core schemas, or ones whose kinds are enumerable.
- A fix to how TypeBox builds schemas reaches the core only in a new release of the core. A fix to its compiler reaches the core's validators when the consumer updates TypeBox.
- Composing across copies relies on TypeBox keeping its schema representation within 1.x. The core relies on it too, because its validators compile bundled schemas with the installed copy. `pnpm test:package` composes an exported schema with the installed copy, but only at the version this repository pins.
