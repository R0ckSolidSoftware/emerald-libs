# Scripting with the CLI

The commands never ask questions, so they are safe to run from a script or an agent. Always pass a command, though. `emerald` on its own opens the interactive mode if both its input and output are a terminal, as they can be in a script you start by hand. Otherwise it prints the help to stderr and exits with 2.

## JSON

Add `--json` to any command but `config`:

```sh
emerald plan refined diamond --json
```

```json
{
  "steps": [ … ],
  "materials": [ … ],
  "totals": { "coins": 0, "currencies": [], "durationSeconds": 28800 }
}
```

The JSON is exactly what the library answers, so the library's pages describe it:

| Command              | Same answer as                                                  |
| -------------------- | --------------------------------------------------------------- |
| `emerald search`     | [`catalog.items.search`](Finding-Items#search)                  |
| `emerald ways`       | [`itemWays`](Ways-and-Plans#ways)                               |
| `emerald plan`       | [`itemPlan`](Ways-and-Plans#plans)                              |
| `emerald greenhouse` | [`catalog.greenhouse.layoutFor`](All-Lookups#cataloggreenhouse) |
| `emerald slayer`     | [`catalog.levels.slayerGoal`](All-Lookups#cataloglevels)        |
| `emerald xp`         | [`catalog.levels.catacombsGoal`](All-Lookups#cataloglevels)     |

Options that only change the text, such as `--slots` and `--tier`, can't be combined with `--json`.

If your script is JavaScript, use [the library](Getting-Started) directly. It saves starting a process for every question.

## Exit codes

| Code | Meaning                                                                   |
| ---- | ------------------------------------------------------------------------- |
| 0    | Success. A search that finds nothing also exits with 0.                   |
| 1    | The question can't be answered, for example because no item has that name |
| 2    | The command was written wrong, such as an unknown option                  |

Answers go to stdout and errors to stderr, as text even with `--json`. In a shell script:

```sh
if plan=$(emerald plan "$item" --json); then
  echo "$plan" > plan.json
else
  echo "No plan for $item" >&2
fi
```

## Steady output

- **Pass ids rather than names**, such as `emerald ways HYPERION`. An id always means one item.
- **Pass `--levels roman` or `--levels number`.** Otherwise the output follows the setting of whoever runs the script.
- **Colour** is off when the output isn't a terminal. `NO_COLOR=1` turns it off everywhere, and `FORCE_COLOR=1` turns it on.
