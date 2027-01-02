# Agent workspace

- Use `.ai/` for specs, tickets, research, reviews, and handoffs. It is not committed. Product documentation lives in `docs/`.
- `planning/` holds the release checklist (`PUBLISH-CHECK.md`) and known problems deferred for later (`LATER.md`). When work defers something until a release, add it to `planning/PUBLISH-CHECK.md`.
- Label each GitHub issue with one type (`bug`, `feature`, `improvement`, `data` or `dependencies`) and at most one status (`needs-decision`, `needs-research`, `blocked` or `deferred`). Each label's description, in `gh label list`, says when it applies. When one issue waits on another, mark it with GitHub's "Blocked by" relationship instead of `blocked`. An issue with no status and no open blocker is ready to build.

## Repo map

| Package             | Published                          | Owns                                                                                                                                           | Start at                                                                          |
| ------------------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `packages/core`     | Yes, as `@r0cksolid/emerald-core`  | The model's schemas, the data files' format, `ItemCatalog` and its queries, the committed snapshot in `data/`, split into a module per subject | `ItemCatalog`, `loadItemCatalog`, then a module's `src/modules/<module>/index.ts` |
| `apps/cli`          | Yes, as `@r0cksolid/emerald-cli`   | The `emerald` command and its interactive mode                                                                                                 | `COMMANDS`, then `reduce` for the interactive mode                                |
| `packages/icons`    | Yes, as `@r0cksolid/emerald-icons` | The items' icons and the game font's glyphs, matched to the core's items by id                                                                 | `src/index.ts`, `createIcons`, `loadIcons`                                        |
| `packages/importer` | No                                 | `pnpm items:import`, the only writer of `packages/core/data/` and `packages/icons/data/`                                                       | `DATA_SOURCES`, `importDirectory`, `writeImport`                                  |
| `packages/textures` | No                                 | `pnpm textures`, which draws the item icons and glyphs as PNGs                                                                                 | `runAssets`, `buildIcons`                                                         |

Every entry of the core and the icons but `./loader` imports nothing from Node; file access lives in the loaders. A module of the core imports only its own files and `src/shared/`. The icons depend on the core, never the other way round. Apps under `apps/` consume both through their public entries only. [Architecture](docs/ARCHITECTURE.md#workspace-boundaries) owns these boundaries and how they are enforced.

Docs, by question:

- How the workspace and the core's modules are divided and why: [Architecture](docs/ARCHITECTURE.md).
- How to set up, test, release and benchmark: [Develop emerald-libs](docs/DEVELOPMENT.md).
- What the snapshot holds, how to refresh it, and the rules the core derives: [Item catalog](docs/ITEMS.md), with [Attribute shards](docs/SHARDS.md) and [Greenhouse](docs/GREENHOUSE.md).
- How icons and glyphs are resolved and drawn: [Item icons and glyphs](docs/ICONS.md).
- What a package offers its callers, and its internals: the `README.md` in its directory. A published package keeps it short, and its guides are in [`docs/wiki/`](docs/wiki/Home.md), which each release copies to the GitHub wiki.
- Why a hard-to-reverse choice was made: [`docs/adr/`](docs/adr/).

## Persistent artifacts

- Write documentation, ADRs, commit messages, PR descriptions, and other persistent artifacts so they stand on their own. Describe the concrete change, rationale, and relevant evidence.
- Never reference local tickets, specs, or research in persistent artifacts unless the reference links directly to a GitHub issue. Keep internal planning context in `.ai/`.

## Who owns a fact

- Give each fact one owner, and link to that owner from every other place instead of restating it. When behaviour changes, edit the owner.
- Let code own what it can state itself: tables, lists, names, numeric limits and output. Keep a function's contract, meaning its ordered rules and its error modes, in its doc comment. Use docs to explain the model, the contract between packages, and why.
- For a number derived from the snapshot, point to `packages/core/data/meta.json` when the meta records it. Otherwise state the revision of each source it was counted from, as the meta records it, or leave the number out.
