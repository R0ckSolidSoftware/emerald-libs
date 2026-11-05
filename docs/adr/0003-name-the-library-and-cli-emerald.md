# 0003. Name the library and CLI Emerald

- **Status:** Accepted
- **Date:** 2026-11-05

## Context

The item library, its importer and the texture addon were imported from Emerald, where the library was `@emerald/items`. `PLAN.md` renamed it to `@grind/core`, and every name followed: the importer became `@grind/importer`, the CLI `@grind/cli` with the `grind` command, and the renderer's environment variables, cache IDs and Docker tags took a `grind` or `GRIND_` prefix.

That naming suggested a separate product. This repository is not one: it is Emerald's library, made workable on its own so that it doesn't depend on the web application. Emerald will replace its own `@emerald/items` and `@emerald/importer` with these packages, and the CLI will ship alongside Emerald.

## Decision

We will name everything after Emerald again:

- The packages are `@emerald/core`, `@emerald/importer` and `@emerald/cli`.
- The command is `emerald`, run in this repository as `pnpm emerald`.
- The renderer's environment variables are `EMERALD_RENDERER_IMAGE` and `EMERALD_RENDERER_LOCK`, its Docker tag is `emerald-icon-renderer:<image sha>`, and the default `ICON_CACHE_ID` is `emerald-official-icons-v1`. These match the names Emerald used before the extraction.

The repository keeps its name, `grind-core`. Nothing depends on it.

## Consequences

- When Emerald moves onto these packages, it deletes its own `@emerald/items` and `@emerald/importer`. Two packages with one name can't sit in one dependency tree.
- The CLI's settings file moves from `grind/settings.json` to `emerald/settings.json` under the same base directory. The old file isn't read, so a saved level style has to be saved again with `emerald config levels <style>`.
- The renderer image is the same image, identified by its configuration digest (ADR 0001), so an image built under the old tag is retagged rather than requalified.
- Temporary download caches move from `grind-minecraft` and `grind-hypixel` to `emerald-minecraft` and `emerald-hypixel`, so the next import downloads its sources once more.
- The `@emerald` npm scope has to be claimed before the first release.
