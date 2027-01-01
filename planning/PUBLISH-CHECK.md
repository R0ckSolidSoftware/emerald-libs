# Publish check

Work deferred until a release of `@r0cksolid/emerald-core`, `@r0cksolid/emerald-icons` and `@r0cksolid/emerald-cli`. Settle each item before the next release, and add to the list whenever something is deferred until a release. A settled item leaves the list, and any reasoning worth keeping moves to the docs or an ADR.

## Releases

- [ ] Save a first page in the [wiki](https://github.com/R0ckSolidSoftware/emerald-libs/wiki) in the browser, with any text, before pushing the release's tag. [The wiki](../docs/DEVELOPMENT.md#the-wiki) says why.
- [ ] Link to [Upgrading from 0.6.0](../docs/wiki/Upgrading-from-0.6.0.md) in the next GitHub Release. It breaks every consumer of the core, and the command's `--snapshot` and `search --json`.
- [ ] Say in the same release that a strict Content-Security-Policy reports one violation when the core is imported, and link to [how to avoid it](../docs/wiki/Browsers-and-Single-Modules.md#content-security-policy-warnings).
- [ ] Measure the speed and publish the first version of `@r0cksolid/emerald-icons`: [#179](https://github.com/R0ckSolidSoftware/emerald-libs/issues/179).
- [ ] Add keywords to the npm packages: [#181](https://github.com/R0ckSolidSoftware/emerald-libs/issues/181).
- [ ] Check the npm pages once the release is published: [#182](https://github.com/R0ckSolidSoftware/emerald-libs/issues/182).
- [ ] Set up the trusted publisher of `@r0cksolid/emerald-icons` shortly before pushing the tag of the release after that. The release that publishes it by hand never uses the configuration, which would then expire.
