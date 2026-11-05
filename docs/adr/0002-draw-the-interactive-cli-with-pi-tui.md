# 0002. Draw the interactive CLI with pi-tui

- **Status:** Accepted
- **Date:** 2026-10-26

## Context

Bare `emerald` in a terminal opens an interactive mode, like Claude Code or Codex: a search field that filters as you type, an item screen showing its ways, and a history to walk back through. Drawing that by hand means writing ANSI code for the alternate screen, differential redraws and key decoding, including Windows key sequences. A library is worth one dependency, kept in the CLI app; the core stays dependency-free.

The repository has no build step. Node 26 runs the TypeScript sources by stripping types, and it cannot run `.tsx`, so no candidate may need JSX. All of the mode's behaviour lives in a pure state machine, and one adapter module draws its state and maps keys to its actions, so the library only renders lines and reads keys.

Three libraries were candidates:

- **Ink 8**, React for terminals and the most widely used. It runs without JSX through React's `createElement`, but brings React and about 40 packages, and tests need `ink-testing-library` or a pseudo-terminal.
- **OpenTUI**, which OpenCode uses. It runs on Node 26 only through the experimental `node:ffi` module, ships native binaries (about 53 MB installed), and is still 0.x.
- **`@earendil-works/pi-tui`**, the terminal UI package of the pi coding agent. It is plain TypeScript with three runtime dependencies, and offers an alternate-screen renderer, text input and differential, synchronized redraws. A component is a function from a width to lines, and tests drive it through a fake terminal object. It shipped 1.0.0 on 2026-10-01.

The owner ran the same two-screen app built on pi-tui 1.4.0 and on Ink 8.0.0 in Windows Terminal, through search, opening items, walking back, paging, resizing and every way of quitting, including a deliberate crash. Both behaved alike.

## Decision

We will draw the interactive mode with `@earendil-works/pi-tui`, pinned to exactly 1.4.0, as a dependency of the CLI app alone. Only the adapter module imports it, and the interactive mode imports the adapter only when it starts, so subcommands load no TUI code.

pi-tui won over Ink because it matches the design: the adapter turns state into lines, which is what a pi-tui component already is, with no second state system and no React. Its three dependencies, and tests through a fake terminal, also fit a project that adds a dependency only when it pays. OpenTUI was ruled out by its experimental runtime requirement and native binaries.

## Consequences

The interactive mode costs three small dependencies, and its rendering is tested without a pseudo-terminal.

The accepted risk is the library's age: it has had four minor releases in its first month, so its API may change. The exact pin means nothing moves without a deliberate upgrade, and the single adapter bounds an upgrade to one file. If pi-tui churns or breaks on a terminal the owner uses, the fallback is Ink through `createElement`, which ran in the same Windows Terminal check; replacing the adapter is the whole migration.

The alternate screen enables mouse tracking, so text selection inside the interactive mode is the library's, not the terminal's. The library's list component filters by prefix only, so the interactive mode filters through the core's own search and draws its own list.
