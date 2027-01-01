# Interactive mode

Run `emerald` on its own in a terminal. It opens a checklist for whatever you want to make, and remembers your progress.

## Start a quest

Type an item's name and press Enter. Add a count if you want more than one, such as `terminator x2`.

The item opens as a **quest**: everything to gather, then everything to make, in order. Work down the list and press Space on each thing you have. The totals shrink as you go, and ticking an item also clears whatever only it needed.

Have part of something? Select its row and type how many, such as `6400` or `137.1k`, then press Enter. The row shows what is left. Enter how many you have right now, so lower the number again once you have used some.

Press Enter on a row to see every other way to get that item.

Progress is saved as you go, so you can close the window at any time. The next time you run `emerald`, your quests are listed first. To start one over, press `r`, then Enter, which clears every tick and every number you entered. That is also how to drop a quest: with neither left, it leaves the list as you open others.

## Look something up

The same search opens other pages too:

- **A mob** shows its drops, best odds first.
- **An NPC** shows where it stands and what it sells.
- **A Greenhouse mutation** shows its layout.
- **A slayer** counts the bosses to your next level. Type your total XP, as the slayer menu shows it.
- **Catacombs or a class** counts the XP to your next level. Type your level and the XP into it, as the Catacombs menu shows them. The Catacombs page also counts the runs of each floor that takes.

On a slayer page, ← and → change the level to reach. On a Catacombs or class page, first select **Your level** or **Goal**, whichever you want to change. A `~` before a floor's XP means it is the wiki's base figure. Type what a run really gives you for a better count. The page remembers what you enter.

## Keys

| Key             | What it does                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------------ |
| ↑ ↓             | Move                                                                                             |
| ← →             | Switch between a family's or a mob's variants, change a level, or pick an item in a list of ways |
| Enter           | Open the selected row                                                                            |
| Space or `x`    | Tick a row off, or back on                                                                       |
| `0`–`9`         | Enter how many you have, or your XP on a level page                                              |
| `/` or Ctrl+K   | Search for something else                                                                        |
| `r`, then Enter | Start the quest over                                                                             |
| Esc             | Go back                                                                                          |
| `q` or Ctrl+C   | Quit, except that `q` first closes an open list of ways                                          |

In the search box, letters and digits type as normal, so only Ctrl+C quits there. PgUp, PgDn, Home and End work everywhere, and so do `j`, `k`, `h`, `l`, `g` and `G` outside the search box.

## Where your progress is kept

Quests and the XP you enter are in `quests.json`, in the `emerald` folder under:

- `%APPDATA%` on Windows
- `~/.config` on macOS and Linux
- `$XDG_CONFIG_HOME` instead, on any system, if you have set it to an absolute path

If the file can't be read, the mode still opens, without your quests, and a warning at the top says so. It never overwrites a file it can't read, so nothing is lost. Quitting prints where the file is and what is wrong with it.

You can have two windows open, and each picks up what the other saves. Avoid changing things in both at the same moment, because then the later save wins.
