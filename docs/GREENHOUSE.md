# Greenhouse

The Greenhouse's mutation and plant records in the snapshot, and where they come from. The rest of the snapshot and its refresh are in [Item catalog](ITEMS.md).

The Greenhouse is a 10x10 grid of slots in the Garden. A plant is anything that occupies a slot. A base crop is a plant the player places, and a mutation is a plant that spawns in an empty slot from the plants around it. NEU holds the mutation items, but not what each one spawns from. Those facts come from [SkyShards-Greenhouse](https://github.com/Campionnn/SkyShards-Greenhouse), which `pnpm items:import` reads the way it reads NEU and [SkyShards](SHARDS.md): a fresh shallow clone of the default branch's HEAD in the same run, with the revision and commit date recorded in the meta and its MIT licence kept as `LICENSE.skyshards-greenhouse`. `--recorded` fetches the recorded revision instead. The importer reads one file, `public/greenhouse/data.json`, and only these fields:

- `crops`: each plant's `size` and `ground`, for every plant that is not a mutation.
- `mutations`: each mutation's `size`, `ground`, `requirements` (a `crop` key and a `count` each) and `special`.

The file also holds drops, spawn weights, growth stages, decay, water and crop effects. The importer reads none of them until a feature needs them.

## Keys and the plant map

A mutation key is its NEU item id in lower case, so `ashwreath` is `ASHWREATH`. A requirement names either a mutation key or a crop key.

The 17 crop keys go through a hand-written map in `packages/importer/src/greenhouse.ts`, because most NEU ids differ from them. For example, `potato` is `POTATO_ITEM`, `cocoa_beans` is `INK_SACK-3`, `nether_wart` is `NETHER_STALK`, `sunflower` is `DOUBLE_PLANT` and `melon` is `MELON`, the Melon Slice. `fire` is Fire, a block with no item, so its plant is `{ "kind": "fire" }` rather than an id.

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
- a `special` label is none of the four, or a mutation has both a special label and requirements;
- a record does not fit the model, such as a mutation with no requirements and no special label, or a count below 1.

## The records

`snapshot.plants` holds one record per crop, in the file's order: the plant, an item by id or Fire, and its size and surface.

`snapshot.mutations` holds one record per mutation, in the file's order: its id, its footprint (1, 2 or 3 slots square), its surface, and either its requirements or its special rule, never both. A requirement is a plant and the minimum number of slots around the mutation's footprint that must hold it. Building a catalog fails when a requirement names a plant with neither a plant nor a mutation record. `catalog.mutationOf(id)` answers a mutation's record, and `catalog.plantOf(plant)` the size and surface of any plant a requirement names.
