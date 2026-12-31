# 0008. Define the schemas in Zod, bundled into the built core

- **Status:** Accepted
- **Date:** 2026-12-31
- **Supersedes:** [0007](0007-bundle-typebox-into-the-built-core.md)

## Context

`@r0cksolid/emerald-core` exports a schema beside each type, and a consumer composes them into its own. They were TypeBox schemas, which are JSON Schema objects. [ADR 0007](0007-bundle-typebox-into-the-built-core.md) bundled the part of TypeBox that builds them into the built core, while the loader's validators and the type declarations still used the installed copy.

Zod states the same rules in less code, and its result says which field of a record is wrong, which the loader's compiled TypeBox check did not. A Zod schema can't hold a TypeBox one, or the reverse, without a type stated by hand, so the two libraries can't share the model for long.

Zod raises the same question TypeBox did: whether the built core imports the consumer's copy or carries its own. A file with one schema took 45 ms to import with the installed Zod and 6 ms with Zod bundled. Schemas built by two copies of the same version compose, validate and report errors together. The types are stricter than the code: Zod writes its minor version into them, so schemas from two minor versions don't type-check together.

The alternatives considered:

- **Stay on TypeBox.** Importing the core stays faster, but its schemas are longer to write and read, and its fast, compiled check doesn't say which field is wrong.
- **Import the installed Zod.** One copy serves both, but every process pays for loading its files.
- **Keep Zod as an ordinary dependency.** A consumer on another minor version would then get a second copy of the types, and type errors when it composes the core's schemas.

## Decision

We will write every schema in Zod and bundle the parts of Zod the core uses into its built JavaScript, the loader's validators included. Zod is a peer dependency, which only the type declarations import, so the core's schemas have the types of the consumer's own copy. The package ships Zod's licence in `dist/THIRD-PARTY-NOTICES.txt`. The sources import Zod as usual.

A check answers whether a value fits, and the core and the importer then keep the value they had. Zod's parsed copy orders its keys by the schema rather than the file and freezes its arrays, and both the shipped data and the positions the build records in it depend on the file's order. A Zod record whose keys aren't a fixed list skips a `__proto__` key without checking its value, so both refuse a value that holds one. The exported schemas keep Zod's behaviour: such a record succeeds, and the data it returns leaves the key out, so a consumer uses that data rather than its own value. Refusing the key there would take a wrapper around each of those schemas, for a key no source holds.

## Consequences

- The loader names the first thing that doesn't fit, in Zod's words and with its path when Zod gives one, as the importer already did. A refused `__proto__` key has no path. When a value fits no arm of a union whose arms share no tag, such as a Greenhouse mutation's, the error may name only the whole record, where TypeBox named a field of one arm.
- Validating a snapshot other than the shipped one is faster and reads no installed file: 204 ms against 332 ms, the median of 20 runs on a Windows machine with Node 26. Loading the shipped snapshot, which needs no schema, takes the same time as before.
- Importing the main entry is slower, 23 ms against 12 ms on the same machine, because Zod builds a larger object for each of the core's roughly 1,100 schemas and parts of schemas. Every `emerald` command pays it too. The entry also grows from 97 KB to 117 KB gzipped. Importing fewer schemas is the way to win that back.
- Zod compiles its checks with `new Function`, and tries once whether it may when the first object schema is built, which importing the core does. A Content-Security-Policy without `unsafe-eval` blocks the attempt, and Zod falls back to checks that aren't compiled. Everything works, but the browser reports one violation, which [the core's README](../../packages/core/README.md#install) says how to avoid.
- Every copy of Zod in a process shares its settings, so a consumer that sets another language in Zod gets the core's error messages in it.
- A fix to Zod's code reaches the core only in a new release of the core.
- Composing across copies relies on Zod keeping its internals compatible within 4.x. `pnpm test:package` composes an exported schema with the installed copy, in JavaScript and in the type check, but only at the version this repository pins.
