# Later

Known problems and wanted features that matter but don't need doing yet. None of them affects the committed snapshot. Each one is written so it can be picked up without other context.

## A source for the XP per dungeon run

The Catacombs page of the interactive mode counts the runs of a floor from what the player types that one run gives, or else from the base XP the community wiki states. Two things are missing: the base of Master Mode IV to VII, and what a run gives beyond the base, for which [#161](https://github.com/R0ckSolidSoftware/emerald-libs/issues/161) says what the wiki and the forum have. As of December 2026, Hypixel's public resources hold no dungeon data, and neither do NEU's `constants/` (`leveling.json`, `rngscore.json`, `misc.json`), SkyHanni-REPO's `constants/` or Skytils' `SkytilsMod-Data`. Pick this up when a maintained data repository publishes the XP every floor awards in both modes, with what it depends on (score, boosts). The core could then count the runs, for `emerald xp` and the class pages too.
