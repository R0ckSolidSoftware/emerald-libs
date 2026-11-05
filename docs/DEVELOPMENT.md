# Develop grind-core

How to set up a checkout, verify a change, generate the item icons, and benchmark search. The workspace layout and its rules are in [Architecture](ARCHITECTURE.md); the catalog and its refresh are in [Item catalog](ITEMS.md).

## Set up

Use Node.js 26.12.1 (recorded in `.node-version`) and pnpm 12.7.0. Install dependencies with:

```sh
pnpm install --frozen-lockfile
# Once per checkout: the texture addon's declarations, for its typecheck.
pnpm --dir packages/textures install --frozen-lockfile --ignore-scripts
```

The texture addon in `packages/textures` is a standalone pnpm workspace with its own lockfile, and the root `pnpm-workspace.yaml` excludes it, so the first command does not install its dependencies. The second installs them for type checking only: `--ignore-scripts` skips building the native modules, which run only in the qualified renderer image. Without it, `pnpm typecheck:textures` fails on missing modules such as `sharp`.

Installing also enables a Husky pre-commit hook that runs oxlint and oxfmt on the staged files.

## Build and verify

```sh
pnpm check
```

`pnpm check` runs, in order, `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm typecheck:textures`, `pnpm test:textures`, `pnpm test` and `pnpm test:package`. Each also runs on its own. `pnpm format` formats sources and documentation. GitHub runs the same two installs and `pnpm check` on every pull request into `dev` or `main`, and on every push to `main` (`.github/workflows/checks.yml`). The same job then builds the root `Dockerfile` up to its `asset-bundle` stage, which installs the workspace and bundles the icon generator without the renderer. That build catches a workspace project the `Dockerfile` or `.dockerignore` leaves out, which `pnpm check` can't, since it doesn't assume Docker. `dev` is the default branch that pull requests target, and its ruleset requires that check; `main` is read-only.

Development needs no build step: Node runs the TypeScript sources directly, and TypeScript only checks types. Only the packed packages are built, each with tsdown and its own `tsdown.config.ts`, and `pnpm pack` in a package's directory runs its build first. `pnpm build:core` builds `@emerald/core` into `packages/core/dist/`, and `pnpm build:cli` builds the `emerald` command into `apps/cli/dist/`. [Architecture](ARCHITECTURE.md#workspace-boundaries) describes what each package contains and how the repository's sources stand in for it. `pnpm typecheck` checks the library, the importer and the root `*.config.ts` files. It leaves out the texture addon, which `pnpm typecheck:textures` checks with its own `packages/textures/tsconfig.json` and Node's export conditions.

`pnpm test` runs Vitest over every `*.test.ts` under `apps/` and `packages/`, except the texture addon's, in a few seconds and without Docker. The library's tests build small catalogs from the helpers in `packages/core/testing/`, and the loader tests read the fixture snapshot in `packages/core/testing/snapshot/`, so no test depends on generated icons.

`pnpm test:package` runs `apps/cli/package.test.ts` with `node:test`, because it tests the packed packages rather than the sources. It packs `@emerald/core` and `@emerald/cli`, which builds both, and packs TypeBox from its installed copy. It then installs all three into a new temporary directory with `pnpm add --offline`, so it never contacts the registry. It runs pnpm through `npm_execpath`, the pinned pnpm that `pnpm test:package` itself runs on, and asserts its version; run on its own with `node --test`, the test refuses to start. The installed `emerald` must print the same `ways` and `plan` answers as the sources and reject an unknown command the same way, and its package must carry each inlined package's copyright and permission notice. A consumer that imports both of the installed core's entries must give the same answers as the sources when Node runs it, and must typecheck, where its `@ts-expect-error` lines fail the check if a declaration loses its type. The test therefore fails if the build, the `exports` swap, the packed files, the data lookup or the declarations break. It takes a few seconds and isn't part of `pnpm test`.

The texture addon's tests use `node:test`. `pnpm test:textures` runs only `packages/textures/host.test.ts`, which checks the Docker launcher against a fake Docker. The export, build and generate tests (`export.test.ts`, `build.test.ts` and `generate.test.ts`) check the renderer environment before they emit pixels, so their rendering cases run only inside the qualified renderer: the Docker image pinned by `QUALIFIED_RENDERER_IMAGE` in `packages/importer/src/manifest.ts`. Anywhere else the export and generate tests fail with "Unqualified icon renderer environment." and the build test skips its rendering cases, which is why `pnpm check` leaves all three out. `node --test packages/textures/glyphs.test.ts` needs only `sharp`, so it runs on a development machine after the texture install. It slices the pinned Hypixel pack, which `pnpm items:import` caches under `emerald-hypixel/` in the system temporary directory, and downloads the pack once when it is absent.

## Generate icons

```sh
pnpm textures
```

`pnpm textures` needs a running Linux Docker engine with Buildx. It runs `packages/textures/host.ts`, which verifies the qualified renderer image, builds the root `Dockerfile`'s `asset-export` target on top of it, and installs the generated PNGs and notices into `public/generated-icons/` and `public/asset-notices/`. `--out <public-root>` installs them under another parent directory, and `--jar <client.jar>` supplies the Minecraft client jar, checked against its pinned hash, so the export need not download it. The first run builds the renderer image from `packages/textures/renderer.Dockerfile` and downloads the official archives; later runs check and reuse the image and the BuildKit cache.

GitHub runs the same export in the Icons workflow (`.github/workflows/icons.yml`) on a standard `ubuntu-24.04` runner. It runs on pull requests into `dev` or `main`, and on pushes to `dev`, that change an input of the export: the icon manifest or the `LICENSE*` notices under `packages/core/data/`, the core's or the importer's sources, the texture addon, the root `Dockerfile` or `.dockerignore`, the workspace's manifests and lockfile, `tsconfig.json`, `.husky/install.mjs`, `.node-version`, or the workflow itself. The launcher verifies the renderer and the export, so a successful run is the check, and the workflow publishes nothing. Building the renderer takes 4–6 minutes and depends on `snapshot.debian.org`, while rendering every icon takes about 25 seconds, so the workflow caches only the renderer image. It saves the image with `docker save` into the Actions cache under `icon-renderer-<store>-<digest>`. The digest is the pin the code reads from `QUALIFIED_RENDERER`, so requalifying the renderer starts a new cache. The store is the runner's Docker image store, `classic` or `containerd`, because an archive saved from the classic store loads into containerd under a manifest id the launcher rejects. On a hit it loads the image, and the launcher finds it and skips the build. After a cold build the workflow saves the image even if a later step of the export fails, but only when its id is one the launcher accepts. A pull request can restore only a cache saved on its own branch, its base branch or `dev`, the default branch, which is why pushes to `dev` run the workflow too.

Nothing in `pnpm check` or the benchmark needs these icons. Run `pnpm textures` when you need the PNGs, such as after a source refresh. [The texture addon's README](../packages/textures/README.md) covers its native environment, caching and publication, and [Item icons and glyphs](ICONS.md) describes what it generates.

## Use the emerald CLI

```sh
pnpm emerald
```

Bare `emerald` in a terminal opens the interactive mode, a quest log. A palette asks what you want to make: type a name, add `x2` for more, and press Enter. An item opens as a quest: its [plan](ITEMS.md#plans) as a tree from the item down to its materials, with the coins, steps and station time left, and a Gather panel of the materials on a wide window. A gathered material shows its skill and what buying it instead would cost. The plan makes an item that two branches need once for both, so the tree splits each step's inputs between its branches in whole items, and the tree's counts add up to the plan's exactly; a branch another branch's runs already cover has no inputs of its own. You tick steps off as you go, and the totals drain.

Not everything is made. A mob opens a page of its drops, best odds first, and the shards hunted from it, one row per method; each drop table is a variant, shown as a tab. An NPC opens a page of what it sells, and an item no way is known for opens a page of what it is used in. Enter on a page's row opens that item.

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

The ways overlay scrolls with ↑ / ↓, `j` / `k`, PgUp / PgDn, and Home / End or `g` / `G`; Esc, Enter or `q` closes it. Ctrl+W deletes the query's last word and Ctrl+U all of it.

It runs on the alternate screen and restores the terminal when it exits, including after an error. Without a terminal on both stdin and stdout, bare `emerald` prints usage and exits 2, so a script never lands in it.

`pnpm emerald --help` lists the commands, and `pnpm emerald <command> --help` lists a command's argument and options. Every command except `config` loads the committed snapshot from `packages/core/data/` without generated icons, so it needs no `pnpm textures` run and no Docker. `--snapshot <dir>` loads another snapshot directory instead, such as a fresh `pnpm items:import` output before it is committed; a relative path is taken from the directory you ran the command in.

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

`emerald plan <item-id>` prints every step to get an item, as the core's `itemPlan` query answers it (see [Plans](ITEMS.md#plans)). It lists numbered steps, inputs first and the item last: what each makes, its way and runs, then what it takes over every run (inputs, currencies, coins and station time) and its unlock requirement. Then it lists the materials no step makes, each with its count and its ways as `emerald ways` prints them; a gathered material also says what buying it instead would cost, and from whom. Then it prints the totals of coins, each currency and station time, leaving out any that are zero. The totals are the snapshot's base values, requirements rather than a shopping list. A section with nothing in it is left out, so an item with no way to expand, such as `EMERALD`, prints only itself as a material. `--count` (default 1) plans for that many of the item; a value that is not a whole number in range is a usage error. `--json` prints the query's answer exactly.

## Benchmark search

```sh
pnpm bench:search --out before.json
pnpm bench:search --out after.json --compare before.json
```

The benchmark loads the committed snapshot from `packages/core/data/` without generated icons, so it needs no `pnpm textures` run, no `public/` directory and no Docker. It takes about 15 seconds.

It times search over a fixed workload: an exact name, two common words (`enchanted` on its first, second, fifth and last page; `minion` on its first two), two typos, an acronym, a short word found in long names, a long name, a query with no matches, two queries with a variant word (`leg bee`, `mithril 3`), which rank twice, and a query written with hyphens for spaces (`aspect-of-the-end`). A case that finds nothing when it should find something stops the run, so a data refresh that shortens a page is caught rather than timed as an empty search.

Each case runs 10 untimed warmups and then 50 timed samples at a page size of 25. The median and p95 use the nearest-rank convention (the sample at rank `ceil(p / 100 × n)`, without interpolation). Ranking time is the elapsed time of one synchronous, in-process `ItemCatalog.search` call, which is CPU work plus any preemption by the operating system. Snapshot load time and memory are measured once per run and reported separately: memory is `process.memoryUsage()` after a forced garbage collection, before and after loading.

The summary prints the commit and whether the working tree has uncommitted changes, the snapshot's NEU revision, the Node version and the machine. `--out` writes the full report as JSON: the environment, the method, timings for each case, and a `results` section with each case's rows in order, an item by its id and a family by its key and member ids, such as `pet:BEE[BEE;0,BEE;4]`. `--compare <report>` checks the current rows against a saved report and lists every case whose order changed; it sets exit code 1 when any did. Use it to confirm that a performance change keeps the ranking identical, or to see exactly what a ranking change moved.

Timings vary from run to run, so compare several runs on the same machine before trusting a difference. The test suite makes no assertions about speed.
