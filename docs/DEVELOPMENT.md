# Develop grind-core

How to set up a checkout, verify a change, generate the item icons, and benchmark search. The workspace layout and its rules are in [Architecture](ARCHITECTURE.md); the catalog and its refresh are in [Item catalog](ITEMS.md).

## Set up

Use Node.js 26.12.1 (recorded in `.node-version`) and pnpm 12.7.0. Install dependencies with:

```sh
pnpm install --frozen-lockfile
```

Installing also enables a Husky pre-commit hook that runs oxlint and oxfmt on the staged files.

## Build and verify

```sh
pnpm check
```

`pnpm check` runs, in order, `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test:textures`, `pnpm test` and `pnpm test:package`. Each also runs on its own. `pnpm format` formats sources and documentation. GitHub runs the same install and `pnpm check` on every pull request into `dev` or `main`, and on every push to `main` (`.github/workflows/checks.yml`). `dev` is the default branch that pull requests target, and its ruleset requires that check; `main` is read-only.

Development needs no build step: Node runs the TypeScript sources directly, and TypeScript only checks types. Only the packed packages are built, each with tsdown and its own `tsdown.config.ts`, and `pnpm pack` in a package's directory runs its build first. `pnpm build:core` builds `@r0cksolid/emerald-core` into `packages/core/dist/`, and `pnpm build:cli` builds the `emerald` command into `apps/cli/dist/`. [Architecture](ARCHITECTURE.md#workspace-boundaries) describes what each package contains and how the repository's sources stand in for it. `pnpm typecheck` checks every TypeScript file under `apps/` and `packages/`, the texture addon's included, and the root `*.config.ts` files.

`pnpm test` runs Vitest over every `*.test.ts` under `apps/` and `packages/`, except the texture addon's, in a few seconds. The library's tests build small catalogs from the helpers in `packages/core/testing/`, and the loader tests read the fixture snapshot in `packages/core/testing/snapshot/`, so no test depends on generated icons.

`pnpm test:package` runs `apps/cli/package.test.ts` with `node:test`, because it tests the packed packages rather than the sources. It packs `@r0cksolid/emerald-core` and `@r0cksolid/emerald-cli`, which builds both, and packs TypeBox from its installed copy. It then installs all three into a new temporary directory with `pnpm add --offline`, so it never contacts the registry. It runs pnpm through `npm_execpath`, the pinned pnpm that `pnpm test:package` itself runs on, and asserts its version; run on its own with `node --test`, the test refuses to start. The installed `emerald` must print the same `ways` and `plan` answers as the sources and reject an unknown command the same way, and its package must carry each inlined package's copyright and permission notice. A consumer that imports both of the installed core's entries must give the same answers as the sources when Node runs it, and must typecheck, where its `@ts-expect-error` lines fail the check if a declaration loses its type. The test therefore fails if the build, the `exports` swap, the packed files, the data lookup or the declarations break. It takes a few seconds and isn't part of `pnpm test`.

The texture addon's tests use `node:test`, and `pnpm test:textures` runs all of them, every `packages/textures/*.test.ts`. They cover the PNG codec, the rasteriser, the image operations, generation, the build, the export, glyphs, the golden list and `runAssets`, with synthetic fixtures and no network. Only `pnpm textures` draws the real corpus; see [Generate icons](#generate-icons).

## Generate icons

```sh
pnpm textures
pnpm textures --check
pnpm textures --record
```

`pnpm textures` needs nothing beyond the setup above. It runs `packages/textures/export-cli.ts` with Node, which exports every icon and glyph from the committed icon manifest and installs the PNGs and notices into `public/generated-icons/` and `public/asset-notices/`. `--out <public-root>` installs them under another parent directory, and `--jar <client.jar>` supplies the Minecraft client jar, checked against its pinned hash, so the export need not download it. The first run downloads the official archives. Later runs reuse the archives and every unchanged icon from the cache under `emerald-icons/` in the system temporary directory.

`--check` compares the exported PNGs with the golden list, `packages/textures/golden-pixels.txt`, before installing, and fails naming every file that differs. `--record` rewrites the list, but refuses new pixels under a file name the list already holds. Re-record it in the same commit as a renderer revision bump; [Revisions and the golden list](ICONS.md#revisions-and-the-golden-list) gives the rule.

GitHub runs `pnpm textures --check` in the Icons workflow (`.github/workflows/icons.yml`) on `ubuntu-latest`, `ubuntu-24.04-arm` and `windows-latest`. It runs on pull requests into `dev` or `main` that change an input of the export: the icon manifest or the `LICENSE*` notices under `packages/core/data/`, the core's or the importer's sources, the texture addon, `scripts/install-pnpm.mjs`, the workspace's manifests and lockfile, `.node-version`, or the workflow itself. A successful run is the check, though not a required one. The same changes pushed to `dev` run it again, and then publish the export as an image for Emerald to copy; [The icon image](ICONS.md#the-icon-image) covers it. Every workflow installs pnpm with `scripts/install-pnpm.mjs`, which downloads the official pnpm 12.7.0 release for Linux x64, Linux arm64 or Windows x64 and checks it against the SHA-256 GitHub publishes for it.

Nothing in `pnpm check` or the benchmark needs these icons. Run `pnpm textures` when you need the PNGs, such as after a source refresh. [The texture addon's README](../packages/textures/README.md) covers its interfaces, caching and publication, and [Item icons and glyphs](ICONS.md) describes what it generates.

## Use the emerald CLI

```sh
pnpm emerald
```

Bare `emerald` in a terminal opens the interactive mode, a quest log. A palette asks what you want to make: type a name, add `x2` for more, and press Enter. An item opens as a quest: its [plan](ITEMS.md#plans) as a tree from the item down to its materials, with the coins, steps and station time left, and a Gather panel of the materials on a wide window. A gathered material shows its skill and what buying it instead would cost. The plan makes an item that two branches need once for both, so the tree splits each step's inputs between its branches in whole items, and the tree's counts add up to the plan's exactly; a branch another branch's runs already cover has no inputs of its own. You tick steps off as you go, and the totals drain.

Not everything is made. A mob opens a page of its drops, best odds first, and the shards hunted from it, one row per method; each drop table is a variant, shown as a tab. An NPC opens a page of what it sells, and an item no way is known for opens a page of what it is used in. A Greenhouse mutation opens a page of its layout, drawn as `emerald greenhouse` draws it: the grid and the surface its own slot needs, then one row per plant with its letters, surface and whether it is itself a mutation. Each kind of plant draws its letters in a colour of its own, in the grid and in its row. A mutation with a special rule states the rule instead. Enter on a page's row opens that item, so an input mutation opens its own layout.

| Key               | Palette                             | Quest                              | Page                   |
| ----------------- | ----------------------------------- | ---------------------------------- | ---------------------- |
| Typing, Backspace | Edits the query, including `q`      | Shortcuts below; `q` quits         | `q` quits              |
| ↑ / ↓, PgUp, PgDn | Choose a row                        | Move through the tree              | Move through the rows  |
| ← / →             | Pick a family's variant             | Fold a branch, or step in and out  | Pick the mob's variant |
| Enter             | Open the row                        | Show the node's ways in an overlay | Open the row           |
| Space or `x`      | Types                               | Tick the node and its branch off   |                        |
| `c` / `e`         | Type                                | Fold or unfold every branch        |                        |
| Ctrl+K            | Start over                          | Open the palette                   | Open the palette       |
| `/`               | Types                               | Open the palette                   | Open the palette       |
| Esc               | Close it, or clear it with no quest | Go back, or open the palette       | Go back                |
| Ctrl+C            | Quit                                | Quit                               | Quit                   |

The ways overlay lists every way to get the node's item, a shard's fusion options as `emerald plan` prints them but with shown names, and what uses the item. It scrolls with ↑ / ↓, `j` / `k`, PgUp / PgDn, and Home / End or `g` / `G`; Esc, Enter or `q` closes it. Ctrl+W deletes the query's last word and Ctrl+U all of it.

It runs on the alternate screen and restores the terminal when it exits, including after an error. Without a terminal on both stdin and stdout, bare `emerald` prints usage and exits 2, so a script never lands in it.

`pnpm emerald --help` lists the commands, and `pnpm emerald <command> --help` lists a command's argument and options. Every command except `config` loads the committed snapshot from `packages/core/data/` without generated icons, so it needs no `pnpm textures` run. `--snapshot <dir>` loads another snapshot directory instead, such as a fresh `pnpm items:import` output before it is committed; a relative path is taken from the directory you ran the command in.

Runes, enchanted books and minions write their level as the game does, such as `Acacia Minion XII`. `pnpm emerald config levels number` saves digits instead, such as `Acacia Minion 12`, and `pnpm emerald config levels roman` goes back; `pnpm emerald config levels` prints the current style. The saved style applies to the interactive mode and to every command's text and `--json` output. `--levels <roman|number>` overrides it for one command, without reading the file. Every other name and all lore stay as the game writes them, and how the importer writes the snapshot doesn't depend on any of this.

The setting lives in `settings.json` under `emerald/` in `$XDG_CONFIG_HOME` when it is set to an absolute path, otherwise `%APPDATA%` on Windows, otherwise `~/.config`. A missing file means the defaults. One that can't be read fails every command with a line naming it, except `emerald config levels <style>`, which replaces it.

Commands are safe to call from scripts and agents. They never prompt, and their output doesn't change when a terminal is attached. It does follow the saved level style, so pass `--levels` to pin a script's output:

- stdout carries only the result, and stderr carries usage and errors. An error is one line; a usage error adds a line pointing to the command's `--help`.
- `--json` prints one JSON document, the core query's answer exactly. Errors stay text on stderr even then.
- Text output is coloured only when stdout is a terminal that supports colour, following Node's `util.styleText`: piped output and `NO_COLOR` give plain text, and `FORCE_COLOR` forces colour on even then. `--json` is never coloured.
- The exit code is 0 on success, 1 when the request can't be answered (an id the catalog lacks, a snapshot that cannot be loaded), and 2 on a usage error such as a missing argument or an unknown option.

### Find an item

```sh
pnpm emerald search refined diamond
pnpm emerald search leg bee --json
pnpm emerald search diamond --limit 10 --offset 10
```

`emerald search <query>...` finds items by name or id, ranked by the core's `ItemCatalog.search`, which also matches typos and variant words such as `leg bee`. Several words form one query. An item row prints its id, shown name and category; a family row prints the family's name, then one line per member with its id, shown name and rarity, marking the member the query named with `>`. Every id printed can be passed straight to `emerald ways`. `--json` prints the search page exactly, including `nextOffset` for the next page. `--limit` (default 25) and `--offset` (default 0) page through the rows, and when more rows follow, the text ends with a line naming the `--offset` that shows them; a value that is not a whole number in range is a usage error. A search that matches nothing prints nothing and exits 0.

### Look up an item's ways

```sh
pnpm emerald ways REFINED_DIAMOND
pnpm emerald ways REFINED_DIAMOND --json
pnpm emerald ways REFINED_DIAMOND --snapshot path/to/snapshot
```

`emerald ways <item-id>` prints every way to get an item, as the core's `itemWays` query answers it: each Obtain group's methods and each Make station that has ways, each way on its own line with its costs, a drop's notes, such as the chest it is found in, and its tags, such as `[upgrade]` or `[during Jerry's Workshop]`. A book's listed source prints as its name, then its tags. Items are named by catalog id, so an input can be passed straight to the next lookup. `--json` prints the query's answer exactly.

### Plan an item

```sh
pnpm emerald plan 'BEE;4'
pnpm emerald plan PIGGY_BANK --count 3
pnpm emerald plan PIGGY_BANK --json
```

`emerald plan <item-id>` prints every step to get an item, as the core's `itemPlan` query answers it (see [Plans](ITEMS.md#plans)). It lists numbered steps, inputs first and the item last: what each makes, its way and runs, then what it takes over every run (inputs, currencies, coins and station time) and its unlock requirement. Then it lists the materials no step makes, each with its count and its ways as `emerald ways` prints them; a gathered material also says what buying it instead would cost, and from whom. An attribute shard, as a step or a material, ends with its fusion options: up to three of its cheapest pairs, each as its two slots' amounts and shards, what one run gives, and the shards one output costs in each tier it uses, chance, then paid, then guaranteed (see [Choosing a fusion](SHARDS.md#choosing-a-fusion)), such as `5 × ATTRIBUTE_SHARD_FORTUNATE_FARMER;1 + 5 × ATTRIBUTE_SHARD_INFILTRATION;1 → 2 · each costs 5 guaranteed shards · planned`. The pair a fused shard's step takes comes first, marked `planned`. A cost can be fractional, since a Special gives 2, and prints to one decimal. Then it prints the totals of coins, each currency and station time, leaving out any that are zero. The totals are the snapshot's base values, requirements rather than a shopping list. A section with nothing in it is left out, so an item with no way to expand, such as `EMERALD`, prints only itself as a material. `--count` (default 1) plans for that many of the item; a value that is not a whole number in range is a usage error. `--json` prints the query's answer exactly.

### Lay out a Greenhouse mutation

```sh
pnpm emerald greenhouse DUSKBLOOM
pnpm emerald greenhouse STOPLIGHT_PETAL --json
```

`emerald greenhouse <mutation-id>` prints how to spawn a Greenhouse mutation, as the core's `greenhouseLayout` query answers it (see [Layouts](GREENHOUSE.md#layouts)).

- **The grid** is cropped to the occupied area. `*` marks the mutation, a letter marks each plant around it, and `·` marks an empty slot. A 1x1 plant has one letter per kind. Each 2x2 or 3x3 plant gets its own letter, so two large neighbours of one kind stay apart.
- **The legend** names each plant by id and shown name, with its letters and the surface it stands on.
- **The input mutations** follow the legend, each with the `emerald greenhouse` command that shows its own layout.

A mutation with a special rule, such as `LONELILY`, prints the rule as a sentence instead. An id that names an item but not a mutation exits 1 with a message saying so. `--json` prints the query's answer exactly.

## Release

`@r0cksolid/emerald-core` and `@r0cksolid/emerald-cli` are released together, at one version, because the CLI depends on the core at exactly its own version. A release is a tag on `dev`:

1. In a pull request into `dev`, set the new `version` in `packages/core/package.json` and `apps/cli/package.json`.
2. Once it merges, tag the merge commit and push the tag:

   ```sh
   git tag v0.2.0
   git push origin v0.2.0
   ```

The Release workflow (`.github/workflows/release.yml`) is the only workflow a tag starts. It first checks the tag, and publishes nothing unless the tag is a plain version such as `v0.2.0`, is on `dev`, and matches both packages' versions. A job without publishing rights then runs `pnpm check` and packs both packages with pnpm, and a separate job, which installs nothing and runs no repository code, publishes the tarballs with npm, the core first. Only that job can mint an npm token, so no dependency's install script or test runs where it could publish. Packing with pnpm matters: only pnpm swaps in `publishConfig.exports` and rewrites the CLI's `workspace:*` dependency, so running `npm publish` in a package's directory would ship `exports` that name the `.ts` sources. A version already on npm is skipped, so rerunning the workflow finishes a release that failed partway. npm authenticates the workflow through trusted publishing, with no stored token. The repository is private, so npm attaches no provenance. Once npm has the version, it calls the Icons workflow, which exports and checks the icons on every platform and publishes [the icon image](ICONS.md#the-icon-image) tagged with the version.

### First release and trusted publishing

npm configures a trusted publisher only for a package that already exists, so each package's first version is published by hand from the commit you will tag, where `<version>` is the version both `package.json` files carry (0.1.0 was published this way):

```sh
pnpm install --frozen-lockfile
pnpm --filter @r0cksolid/emerald-core pack --pack-destination ../release
pnpm --filter @r0cksolid/emerald-cli pack --pack-destination ../release
npm login
npm publish ../release/r0cksolid-emerald-core-<version>.tgz --access public
npm publish ../release/r0cksolid-emerald-cli-<version>.tgz --access public
```

Then push the tag as above. The Release workflow finds both versions on npm and skips them, then still publishes the icon image tagged with the version.

Before the next release, configure a trusted publisher for each package on npmjs.com, under the package's settings: GitHub Actions, the `R0ckSolidSoftware` organisation, the `emerald-libs` repository and the `release.yml` workflow, with no environment and with `npm publish` allowed, since the workflow publishes directly rather than staging. A new configuration expires unless a publish through it succeeds within 2 days, so configure it shortly before you push the release's tag.

## Benchmark search

```sh
pnpm bench:search --out before.json
pnpm bench:search --out after.json --compare before.json
```

The benchmark loads the committed snapshot from `packages/core/data/` without generated icons, so it needs no `pnpm textures` run and no `public/` directory. It takes about 15 seconds.

It times search over a fixed workload: an exact name, two common words (`enchanted` on its first, second, fifth and last page; `minion` on its first two), two typos, an acronym, a short word found in long names, a long name, a query with no matches, two queries with a variant word (`leg bee`, `mithril 3`), which rank twice, and a query written with hyphens for spaces (`aspect-of-the-end`). A case that finds nothing when it should find something stops the run, so a data refresh that shortens a page is caught rather than timed as an empty search.

Each case runs 10 untimed warmups and then 50 timed samples at a page size of 25. The median and p95 use the nearest-rank convention (the sample at rank `ceil(p / 100 × n)`, without interpolation). Ranking time is the elapsed time of one synchronous, in-process `ItemCatalog.search` call, which is CPU work plus any preemption by the operating system. Snapshot load time and memory are measured once per run and reported separately: memory is `process.memoryUsage()` after a forced garbage collection, before and after loading.

The summary prints the commit and whether the working tree has uncommitted changes, the snapshot's NEU revision, the Node version and the machine. `--out` writes the full report as JSON: the environment, the method, timings for each case, and a `results` section with each case's rows in order, an item by its id and a family by its key and member ids, such as `pet:BEE[BEE;0,BEE;4]`. `--compare <report>` checks the current rows against a saved report and lists every case whose order changed; it sets exit code 1 when any did. Use it to confirm that a performance change keeps the ranking identical, or to see exactly what a ranking change moved.

Timings vary from run to run, so compare several runs on the same machine before trusting a difference. The test suite makes no assertions about speed.
