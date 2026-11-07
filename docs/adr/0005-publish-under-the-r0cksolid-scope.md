# 0005. Publish under the `@r0cksolid` scope

- **Status:** Accepted
- **Date:** 2026-11-07

Supersedes the package names in [0003](0003-name-the-library-and-cli-emerald.md).

## Context

[ADR 0003](0003-name-the-library-and-cli-emerald.md) named the packages `@emerald/core`, `@emerald/importer` and `@emerald/cli`, and left the `@emerald` npm scope to be claimed before the first release. That scope is not available. The npm registry already has a user or organisation named `emerald`, with no public packages, and npm rarely transfers a name away from an existing account.

R0ck Solid Software, which owns this repository and Emerald, has claimed the `r0cksolid` npm organisation instead.

## Decision

Every package moves to the `@r0cksolid` scope and keeps Emerald in its name:

- `@emerald/core` becomes `@r0cksolid/emerald-core`.
- `@emerald/cli` becomes `@r0cksolid/emerald-cli`.
- `@emerald/importer` becomes `@r0cksolid/emerald-importer`.
- `@emerald/textures` becomes `@r0cksolid/emerald-textures`.

The unpublished importer and texture addon follow, so the workspace has one naming scheme. The rest of ADR 0003 stands: the command is still `emerald`, and the renderer's environment variables, Docker tag and cache ID keep their `emerald` names.

## Consequences

- Emerald imports `@r0cksolid/emerald-core` in place of its own `@emerald/items`. Its own `@emerald/importer` no longer shares a name with this repository's importer, but it still retires, since this repository's importer replaces it.
- The `emerald` command, its settings file and the renderer's caches are unchanged, because none of them depended on the scope.
- The scope also has room for R0ck Solid Software's other packages.
