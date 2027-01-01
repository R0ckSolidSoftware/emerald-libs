# Getting started

This page takes you from an empty folder to a plan for a Hyperion. You need Node 26 or later.

## 1. Install

```sh
mkdir my-skyblock-tool
cd my-skyblock-tool
npm init -y
npm install @r0cksolid/emerald-core
```

The package is ESM only, so name your files `.mjs`, or set `"type": "module"` in `package.json`.

## 2. Load the catalog

The catalog is the object you ask everything. Create `index.mjs`:

```js
import { loadItemCatalog } from '@r0cksolid/emerald-core/loader'

const catalog = loadItemCatalog()

console.log(catalog.items.get('HYPERION'))
// { id: 'HYPERION', displayName: 'Hyperion', rarity: 'LEGENDARY', category: 'item' }
```

Run it with `node index.mjs`. Create the catalog once and share it: it reads each data file on first use and keeps it.

## 3. Ask for a plan

```js
import { loadItemCatalog } from '@r0cksolid/emerald-core/loader'
import { itemPlan } from '@r0cksolid/emerald-core/plan'

const catalog = loadItemCatalog()
const nameOf = (id) => catalog.items.get(id)?.displayName ?? id

const plan = itemPlan(catalog, 'HYPERION', 1)

console.log('Gather')
for (const { item, count } of plan.materials) console.log(`  ${count} × ${nameOf(item)}`)

console.log('Make, in order')
for (const { item, count } of plan.steps) console.log(`  ${count} × ${nameOf(item)}`)
```

```text
Gather
  8 × L.A.S.R.'s Eye
  24 × Wither Catalyst
  1 × Necron's Handle
Make, in order
  1 × Necron's Blade (Unrefined)
  1 × Hyperion
```

Answers name items by id, and `catalog.items.get(id)` gives the name to show.

## Where next

- To let people type a name instead of an id, read [Finding items](Finding-Items).
- To show where a material comes from, read [Ways and plans](Ways-and-Plans).
- For mobs, NPCs, pets, shards and the rest, see [All lookups](All-Lookups).
- To run this in a browser, read [Browsers and single modules](Browsers-and-Single-Modules).
