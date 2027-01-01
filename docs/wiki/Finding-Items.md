# Finding items

Every item has an id, such as `REFINED_DIAMOND`, and every other lookup takes that id. This page shows how to get from what a person types to an id.

## Search

```js
import { loadItemCatalog } from '@r0cksolid/emerald-core/loader'

const catalog = loadItemCatalog()

const page = catalog.items.search('refined dimond', 10, 0)
console.log(page.rows[0])
// {
//   kind: 'item',
//   item: { id: 'REFINED_DIAMOND', displayName: 'Refined Diamond', rarity: 'EPIC', category: 'item' }
// }
```

The arguments are the query, the most rows to return, and how many to skip. Search ignores case and forgives typos. For the next page, pass `page.nextOffset` as the third argument; it is `null` on the last page.

## Pets, minions and enchanted books

These come in several versions, so search puts them in one row, a **family**:

```js
const [row] = catalog.items.search('leg bee', 10, 0).rows

if (row.kind === 'family') {
  console.log(row.members.map((member) => member.id))
  // [ 'BEE;0', 'BEE;1', 'BEE;2', 'BEE;3', 'BEE;4', 'BEE;5' ]
  console.log(row.target) // BEE;4
}
```

`target` is the member the query asked for, here the Legendary Bee. It is missing when the query names none.

## From a result to an id

A search gives suggestions, so let the person pick one rather than taking the first. `melon`, for example, fits several items. A page can mix both kinds of row, and has no rows when nothing matches:

```js
function idsOf(row) {
  if (row.kind === 'item') return [row.item.id]
  return row.target ? [row.target] : row.members.map((member) => member.id)
}

const choices = catalog.items.search('bat leg', 5, 0).rows.flatMap(idsOf)
console.log(choices[0]) // BAT;4
```

Pass the chosen id to any other lookup, such as [`itemWays`](Ways-and-Plans).

## Narrow the search

```js
catalog.items.search('bee', 10, 0, { categories: ['pet'], rarities: ['LEGENDARY'] })
```

The categories are `item`, `pet`, `minion`, `enchantedBook`, `shard`, `npc`, `mob`, `skin` and `furniture`. Filter here rather than on the result, so that pages stay full.

Mobs and NPCs are in the search too. Leave out their categories if you only want things a player can hold.

## Names

- `catalog.items.get(id)?.displayName` is the name to show. It is plain text.
- `catalog.items.sharesName(id)` tells you when two items have the same name, such as the Common and the Legendary Bee. Show the rarity or the id beside those.
- `catalog.items.gameNameOf(id)` is the name as the game writes it. It can contain symbols only the game's font has.

Runes, minions and enchanted books write their level as the game does, such as `Acacia Minion XII`. For `Acacia Minion 12`, load the catalog with `loadItemCatalog({ levels: 'number' })`.

For an id that doesn't exist, `get` and `gameNameOf` give `undefined`, and `sharesName` gives `false`.
