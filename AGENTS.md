# Agent workspace

- Use `.ai/` for specs, tickets, research, reviews, and handoffs. It is not committed. Product documentation lives in `docs/`.
- `packages/core` is `@r0cksolid/emerald-core`, the library. Its main entry imports nothing from Node; file access lives in its `./loader` entry. Apps under `apps/` consume it through those public entries only.
- `planning/` holds the committed plans (`PLAN.md`, then `CRAFTING.md`, which builds on it) the release checklist (`PUBLISH-CHECK.md`), and known problems deferred for later (`LATER.md`). When work defers something until a release, add it to `planning/PUBLISH-CHECK.md`.

## Persistent artifacts

- Write documentation, ADRs, commit messages, PR descriptions, and other persistent artifacts so they stand on their own. Describe the concrete change, rationale, and relevant evidence.
- Never reference local tickets, specs, or research in persistent artifacts unless the reference links directly to a GitHub issue. Keep internal planning context in `.ai/`.

## Who owns a fact

- Give each fact one owner, and link to that owner from every other place instead of restating it. When behaviour changes, edit the owner.
- Let code own what it can state itself: tables, lists, names, numeric limits and output. Keep a function's contract, meaning its ordered rules and its error modes, in its doc comment. Use docs to explain the model, the contract between packages, and why.
- For a number derived from the snapshot, point to `snapshot.meta.json` when the meta records it. Otherwise state the revision of each source it was counted from, as the meta records it, or leave the number out.
