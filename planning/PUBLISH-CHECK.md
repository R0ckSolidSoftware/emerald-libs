# Publish check

Work deferred until a release of `@r0cksolid/emerald-core` and `@r0cksolid/emerald-cli`. Settle each item before the next release, and add to the list whenever something is deferred until a release. A settled item leaves the list, and any reasoning worth keeping moves to the docs or an ADR.

## Releases

- [ ] Name in the next GitHub Release that the built core carries its own copy of the code that builds its schemas, so they ignore a consumer's TypeBox settings: one that turns on `immutableTypes` or `enumerableKind` before importing the core no longer gets frozen core schemas, or ones whose kinds are enumerable. The core's download also grows by about a fifth, from about 1,300 KB to 1,560 KB, mostly for `dist/prepared.json`, which lets the loader read single records of the snapshot.
