# Develop emerald-libs

How to set up a checkout, verify a change, generate the item icons, and benchmark search. The workspace layout and its rules are in [Architecture](ARCHITECTURE.md); the catalog and its refresh are in [Item catalog](ITEMS.md).

## Set up

Use Node.js 26.12.1 (recorded in `.node-version`) and pnpm 12.30.1. Install dependencies with:

```sh
pnpm install --frozen-lockfile
```

Installing also enables a Husky pre-commit hook that runs oxlint and oxfmt on the staged files.

## Build and verify

```sh
pnpm check
```

`pnpm check` runs, in order, `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm test:package`. Each also runs on its own. `pnpm format` formats sources and documentation. GitHub runs the same install and `pnpm check` on every pull request into `dev` or `main`, and on every push to `main` (`.github/workflows/checks.yml`). `dev` is the default branch that pull requests target. Its ruleset takes changes only through a pull request, merged or squashed once that check passes, the branch is up to date with `dev` and every review thread is resolved. Releases don't use `main`. Its rulesets require the same, allow only merge commits, and also need an approval, which a repository admin can bypass.

Development needs no build step: Node runs the TypeScript sources directly, and TypeScript only checks types. Only the packed packages are built, each with tsdown and its own `tsdown.config.ts`, and `pnpm pack` in a package's directory runs its build first. `pnpm build:core` builds `@r0cksolid/emerald-core` into `packages/core/dist/`, `pnpm build:icons` builds `@r0cksolid/emerald-icons` into `packages/icons/dist/`, and `pnpm build:cli` builds the `emerald` command into `apps/cli/dist/`. [Architecture](ARCHITECTURE.md#workspace-boundaries) describes what each package contains and how the repository's sources stand in for it. `pnpm lint` runs oxlint with `@cloudflare/oxlint-config` as published, and `oxlint.config.ts` names the only kinds of exception. Fix a finding rather than suppressing it: an `oxlint-disable` comment is an exception too. The preset's type-aware rules run on `tsrs`, which also reports type errors. `pnpm typecheck` checks every TypeScript file under `apps/` and `packages/`, the texture addon's included, and the root `*.config.ts` files, then checks every entry of the core and the icons but their loaders again without Node's types, as [Architecture](ARCHITECTURE.md#workspace-boundaries) explains.

Every test runs on Vitest. `pnpm test` runs every `*.test.ts` under `apps/` and `packages/`, except `apps/cli/package.test.ts`, in several seconds. That one has a command of its own, `pnpm test:package`, described below. `vitest.config.ts` defines the two as projects, with the exact globs, so Vitest runs both when no `--project` picks one, as in `pnpm exec vitest run`. Start it through pnpm, because the package tests fail without it. `pnpm check` runs both too. Two suffixes mark a file that differs from a plain `*.test.ts`:

- `*.committed.test.ts` tests against the committed data rather than a fixture, so a refresh can fail it.
- `*.test-helper.ts` holds fixtures that several test files share. It is not a test, and no runner picks it up.

The library's tests build small catalogs from the helpers in `packages/core/testing/`, the CLI's tests read the fixture snapshot in `packages/core/testing/snapshot/`, which the core's loader tests check, and the icons' tests the fixture icons and images in `packages/icons/testing/`, so no test depends on generated icons.

`pnpm test:package` runs `apps/cli/package.test.ts` on its own, because it tests the packed packages rather than the sources. It packs `@r0cksolid/emerald-core`, `@r0cksolid/emerald-icons` and `@r0cksolid/emerald-cli`, which builds them, and packs Zod from its installed copy. It then installs all four into a new temporary directory with `pnpm add --offline`, so it never contacts the registry. It runs pnpm through `npm_execpath`, the pinned pnpm that `pnpm test:package` itself runs on, and asserts its version; run without pnpm, the test refuses to start. The installed `emerald` must print the same `ways` and `plan` answers as the sources and reject an unknown command the same way. It must also still answer with a saved setting, and each package must carry the copyright and permission notice of every package it inlines. A consumer that imports the installed core's entries must give the same answers as the sources when Node runs it, and must typecheck under both the `nodenext` and the `bundler` resolution, where its `@ts-expect-error` lines fail the check if a declaration loses its type. The consumer's own Zod must compose a schema the core exports, in JavaScript and in the type check. Code must load only what it needs: a module's entry its own code and data, a loader or a command neither Zod nor a schema, and a search no lore. A loader must refuse a changed data file by name. Each package must ship every entry its sources have and the notices of its own sources. The test therefore fails if the build, the `exports` swap, the packed files, the data lookup or the declarations break. It takes several seconds and isn't part of `pnpm test`.

The texture addon's tests, in `packages/textures/src/`, cover the PNG codec, the rasteriser, the image operations, generation, the build, the export, glyphs, the golden list and `runAssets`, with synthetic fixtures and no network. Only `pnpm textures` draws the real corpus; see [Generate icons](#generate-icons).

## Generate icons

```sh
pnpm textures
```

`pnpm textures` draws every item icon and glyph from the committed icon manifest and installs the PNGs under `public/`. It needs nothing beyond the setup above. Nothing in `pnpm check` or the benchmark needs these icons, so run it when you need the PNGs, such as after a source refresh. [Asset generation](ICONS.md#asset-generation) describes its flags and what it reads and installs, [Revisions and the golden list](ICONS.md#revisions-and-the-golden-list) says when to re-record the golden list with it, and [the texture addon's README](../packages/textures/README.md) describes the code behind it.

GitHub runs the export in the Icons workflow, `.github/workflows/icons.yml`. A passing run means that every platform the workflow lists drew each icon and glyph with exactly the pixels the golden list records. Every workflow installs pnpm with `scripts/install-pnpm.mjs`, which downloads the official pnpm 12.30.1 release for Linux x64, Linux arm64 or Windows x64 and checks it against the SHA-256 GitHub publishes for it.

## Use the emerald CLI

```sh
pnpm emerald
```

`pnpm emerald` runs the `emerald` command from its sources and passes on its arguments, such as `pnpm emerald plan REFINED_DIAMOND --count 2`. It loads the snapshot in `packages/core/data/`, so it needs no build and no `pnpm textures` run. The wiki describes [the commands](wiki/CLI-Commands.md) and the settings, [the interactive mode](wiki/Interactive-Mode.md), and [the output contract](wiki/Scripting-with-the-CLI.md) for scripts and agents.

## Release

`@r0cksolid/emerald-core`, `@r0cksolid/emerald-icons` and `@r0cksolid/emerald-cli` are released together, at one version, because the other two depend on the core at exactly their own version. Each package's `engines` names a minimum Node version and no maximum, since a ceiling only blocks newer Node. Lowering that minimum later is not a breaking change, but raising it is. A release is a tag on `dev`:

1. Settle every open issue in the [`Next release`](https://github.com/R0ckSolidSoftware/emerald-libs/milestone/5) milestone. An issue there can say that it has to wait until just before the tag.
2. In a pull request into `dev`, set the new `version` in `packages/core/package.json`, `packages/icons/package.json` and `apps/cli/package.json`.
3. Once it merges, tag the merge commit and push the tag:

   ```sh
   git tag v0.2.0
   git push origin v0.2.0
   ```

   Only a repository admin can create, move or delete a `v*` tag, because pushing one starts the Release workflow, which can publish to npm.

The Release workflow (`.github/workflows/release.yml`) is the only workflow a tag starts. It first checks the tag, and publishes nothing unless the tag is a plain version such as `v0.2.0`, is on `dev`, and matches every package's version. A job without publishing rights then runs `pnpm check` and packs the packages with pnpm, and a separate job, which installs nothing and runs no repository code, publishes the tarballs with npm, the core first. Only that job can mint an npm token, so no dependency's install script or test runs where it could publish. Packing with pnpm matters: only pnpm swaps in `publishConfig.exports` and rewrites the `workspace:*` dependencies, so running `npm publish` in a package's directory would ship `exports` that name the `.ts` sources. A version already on npm is skipped, so rerunning the workflow finishes a release that failed partway. npm authenticates the workflow through trusted publishing, with no stored token. The repository is public, so npm attaches provenance to each version the workflow publishes. A release also publishes the icon image, which [The icon image](ICONS.md#the-icon-image) describes, and updates [the wiki](#the-wiki).

### First release and trusted publishing

npm configures a trusted publisher only for a package that already exists, so each package's first version is published by hand from the commit you will tag, where `<version>` is the version every `package.json` carries (0.1.0 of the core and the CLI was published this way). When only one package is new, publish only that one by hand:

```sh
pnpm install --frozen-lockfile
pnpm --filter @r0cksolid/emerald-core pack --pack-destination ../release
pnpm --filter @r0cksolid/emerald-icons pack --pack-destination ../release
pnpm --filter @r0cksolid/emerald-cli pack --pack-destination ../release
npm login
npm publish ../release/r0cksolid-emerald-core-<version>.tgz --access public
npm publish ../release/r0cksolid-emerald-icons-<version>.tgz --access public
npm publish ../release/r0cksolid-emerald-cli-<version>.tgz --access public
```

Then push the tag as above. The Release workflow finds those versions on npm and skips them, publishes the rest, then still publishes the icon image.

npm matches a trusted publisher against the `repository` each package's `package.json` declares. Before the release after a package's first, configure a trusted publisher for it on npmjs.com, under the package's settings: GitHub Actions, the `R0ckSolidSoftware` organisation, the `emerald-libs` repository and the `release.yml` workflow, with no environment and with `npm publish` allowed, since the workflow publishes directly rather than staging. A new configuration expires unless a publish through it succeeds within 2 days, so configure it shortly before you push that release's tag. The first release can't use it, because the workflow skips a version published by hand.

### The wiki

The guides for the packages' users are in `docs/wiki/`, one file per page of the [GitHub wiki](https://github.com/R0ckSolidSoftware/emerald-libs/wiki). Edit them there, in the pull request that changes what they describe. Once npm has a release, the Release workflow makes the wiki an exact copy of that directory, so the wiki always describes the released version, and an edit made on GitHub is lost with the next release. Link from one page to another by its file name without `.md`, which is how the wiki names its pages.

GitHub only creates the wiki's repository when someone saves the first page in the browser. Until then, the workflow's wiki job fails, after npm has the packages, and can be rerun on its own.

## Benchmark search

```sh
pnpm bench:search --out before.json
pnpm bench:search --out after.json --compare before.json
```

The benchmark loads the committed snapshot from `packages/core/data/`, so it needs no `pnpm textures` run and no `public/` directory. It takes about 15 seconds.

It times search over a fixed workload: an exact name, two common words (`enchanted` on its first, second, fifth and last page; `minion` on its first two), two typos, an acronym, a short word found in long names, a long name, a query with no matches, two queries with a variant word (`leg bee`, `mithril 3`), which rank twice, and a query written with hyphens for spaces (`aspect-of-the-end`). A case that finds nothing when it should find something stops the run, so a data refresh that shortens a page is caught rather than timed as an empty search.

Each case runs 10 untimed warmups and then 50 timed samples at a page size of 25. The median and p95 use the nearest-rank convention (the sample at rank `ceil(p / 100 × n)`, without interpolation). Ranking time is the elapsed time of one synchronous, in-process `catalog.items.search` call, which is CPU work plus any preemption by the operating system. The time to open the catalog and answer its first search, which reads and indexes the items, and the memory it takes are measured once per run and reported separately: memory is `process.memoryUsage()` after a forced garbage collection, before and after loading.

The summary prints the commit and whether the working tree has uncommitted changes, the snapshot's NEU revision, the Node version and the machine. `--out` writes the full report as JSON: the environment, the method, timings for each case, and a `results` section with each case's rows in order, an item by its id and a family by its key and member ids, such as `pet:BEE[BEE;0,BEE;4]`. `--compare <report>` checks the current rows against a saved report and lists every case whose order changed; it sets exit code 1 when any did. Use it to confirm that a performance change keeps the ranking identical, or to see exactly what a ranking change moved.

Timings vary from run to run, so compare several runs on the same machine before trusting a difference. The test suite makes no assertions about speed.
