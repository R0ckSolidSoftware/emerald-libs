# Agent workspace

- Use `.ai/` for specs, tickets, research, reviews, and handoffs. It is not committed. Product documentation lives in `docs/`.
- `packages/core` is `@r0cksolid/emerald-core`, the library. Its main entry imports nothing from Node; file access lives in its `./loader` entry. Apps under `apps/` consume it through those public entries only.
- `planning/` holds the committed plans (`PLAN.md`, then `CRAFTING.md`, which builds on it) the release checklist (`PUBLISH-CHECK.md`), and known problems deferred for later (`LATER.md`). Nothing is published yet: when work defers something until the first release, add it to `planning/PUBLISH-CHECK.md`.

## Persistent artifacts

- Write documentation, ADRs, commit messages, PR descriptions, and other persistent artifacts so they stand on their own. Describe the concrete change, rationale, and relevant evidence.
- Never reference local tickets, specs, or research in persistent artifacts unless the reference links directly to a GitHub issue. Keep internal planning context in `.ai/`.
