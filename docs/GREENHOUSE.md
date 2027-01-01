# Greenhouse

The Greenhouse's mutation and plant records, where they come from, and the lookups over them. The other records and their refresh are in [Item catalog](ITEMS.md).

The Greenhouse is a module of its own, `packages/core/src/greenhouse/`, with its data in `greenhouse.json`. `createGreenhouse(records)` builds its lookups, which a catalog carries as `catalog.greenhouse`, and the `Greenhouse` type documents each one.

The Greenhouse is a 10x10 grid of slots in the Garden. A plant is anything that occupies a slot. A base crop is a plant the player places, and a mutation is a plant that spawns in an empty slot from the plants around it. NEU holds the mutation items, but not what each one spawns from. Those facts come from [SkyShards-Greenhouse](https://github.com/Campionnn/SkyShards-Greenhouse), which `pnpm items:import` reads the way it reads NEU and [SkyShards](SHARDS.md): a fresh shallow clone of the default branch's HEAD in the same run, with the revision and commit date recorded in the meta and its MIT licence kept as `LICENSE.skyshards-greenhouse`. `--recorded` fetches the recorded revision instead. The importer reads one file, `public/greenhouse/data.json`, and only these fields:

- `crops`: each plant's `size` and `ground`, for every plant that is not a mutation.
- `mutations`: each mutation's `size`, `ground`, `requirements` (a `crop` key and a `count` each) and `special`.

The file also holds drops, spawn weights, growth stages, decay, water and crop effects. The importer reads none of them until a feature needs them.

## Keys and the plant map

A mutation key is its NEU item id in lower case, so `ashwreath` is `ASHWREATH`. A requirement names either a mutation key or a crop key.

The crop keys go through a hand-written map in `packages/importer/src/greenhouse.ts`, because most NEU ids differ from them. For example, `potato` is `POTATO_ITEM`, `cocoa_beans` is `INK_SACK-3`, `nether_wart` is `NETHER_STALK`, `sunflower` is `DOUBLE_PLANT` and `melon` is `MELON`, the Melon Slice. `fire` is Fire, a block with no item, so its plant is `{ "kind": "fire" }` rather than an id.

The four `special` labels map to the core's special rules: `requires_zero_adjacent` is `emptyRing` (Lonelily), `all_positive_crop_effects` is `everyPositiveEffect` (Godseed), `explode_turtlellini_with_blastberry` is `turtlelliniExplosion` (Shellfruit) and `grow_the_jerryseed` is `jerryseedQuest` (Jerryflower).

## Import checks

SkyShards-Greenhouse is an app's data file, not a published dataset, so the import is rejected when it stops matching NEU, leaving the committed snapshot untouched. The error names the key. The import fails when:

- the file is missing or does not fit the shape the importer reads, such as a surface the core does not know;
- a crop key has no entry in the plant map;
- a crop's mapped id is not a NEU item;
- a mutation key is not a NEU mutation item, whose last lore line ends in `MUTATION`;
- two mutation keys give the same id, such as `ashwreath` and `ASHWREATH`;
- a NEU mutation item has no mutation in the file, so a dropped mutation can't vanish from the snapshot unnoticed;
- a requirement names a key that is neither a crop nor a mutation;
- a mutation names one key in two requirements;
- a `special` label is none of the four, or a mutation has both a special label and requirements;
- a record does not fit the model, such as a mutation with no requirements and no special label, or a count below 1.

## The records

`plants` holds one record per crop, in the file's order: the plant, an item by id or Fire, and its size and surface.

`mutations` holds one record per mutation, in the file's order: its id, its footprint (1, 2 or 3 slots square), its surface, and either its requirements or its special rule, never both. A requirement is a plant and the minimum number of slots around the mutation's footprint that must hold it. An import fails when two mutations share an id, or when a requirement names a plant with neither a plant nor a mutation record, or a plant another requirement of the same mutation names. The lookups trust the records, so they don't repeat those checks. `greenhouse.get(id)` answers a mutation's record, and `greenhouse.siteOf(plant)` the size and surface of any plant a requirement names.

## Layouts

`greenhouse.layoutFor(id)` answers how to spawn one mutation. `GreenhouseLayoutSchema` describes the answer, a union on `kind`:

- `special`: a mutation with a special rule, answered with the rule, such as `emptyRing` for Lonelily.
- `layout`: the target's footprint, and the plants to place around it. Each placed plant carries its plant, an item or Fire, its footprint and surface, and `mutation`, which is true when the plant is itself a mutation. A caller can then ask for that mutation's own layout.

An id that is not a mutation answers `undefined`.

Positions are plot coordinates, `x` and `z` from 0 to 9, the frame the Hypixel API's `greenhouse_slots` uses. A footprint's `x` and `z` are its corner nearest the origin. The target stands at the centre of the grid, so its whole ring and any large neighbour lie on the grid.

**The ring.** A requirement counts the slots of its plant in the target's ring: every slot 8-way adjacent to the target's footprint, minus the footprint, and only slots on the grid. That is 8 slots for a 1x1 target, 12 for 2x2 and 16 for 3x3. A large neighbour counts once for each of its slots inside the ring, so a 3x3 Snoozling along one side of a 1x1 target counts 3 times. Counts are minimums. `ringSlots` holds this rule, and later whole-grid planning reads it from there. The patch notes say only "surrounded", but the 8-way ring is confirmed in game: diagonal slots count, not only the 4 orthogonal ones. SkyShards-Greenhouse's simulator and the wiki count it the same way.

**Placement.** Plants never overlap each other or the target. The query places large neighbours (2x2 and 3x3) first, with a small search that tries the positions reaching the most ring slots first. Each large plant stops once its count is met. 1x1 plants then fill exactly their counts of the ring slots left. A layout holds more of a plant than its record needs only where a large neighbour reaches more ring slots than the count. For example, Stoplight Petal's 8-slot ring holds exactly 4 Snoozling and 4 Noctilume slots, which takes two of each, arranged in a pinwheel. A committed test builds every committed mutation's answer. It checks each layout's ring counts and footprints without the query's own ring rule, so a refresh that adds a mutation no layout fits fails there.
