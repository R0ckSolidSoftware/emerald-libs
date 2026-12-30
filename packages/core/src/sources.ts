// The sources an enchanted book's lore names: reading its block, and the hand-kept table
// that gives each source name its place in the taxonomy.
import { Type } from 'typebox';
import type { Static } from 'typebox';
import { fromRoman } from './level-style.ts';
import { perk, when } from './gates.ts';
import type { EventTag } from './gates.ts';
import type { ListedMethod } from './ways.ts';

/**
 * A way a book's lore or a shard's hunting line names and nothing else states: the
 * source's name, such as `Miria's Shop (Level 3+)` as the lore writes it, or `Kuudra`. It
 * has no odds, costs or inputs, because the text gives none.
 */
export const ListedSourceSchema = Type.Object(
  { kind: Type.Literal('listed'), name: Type.String({ minLength: 1 }) },
  { additionalProperties: false },
);
export type ListedSource = Static<typeof ListedSourceSchema>;

/** One line of a source block: the source's name and the levels it gives, both included. */
export type SourceLine = { name: string; from: number; to: number };

/** A bulleted source line, the range last, such as ` - Catacombs (I-V)`. */
const BULLETED_LINE =
  /^ - (?<name>.+) \((?<from>[IVXLCDM]+)(?:-(?<to>[IVXLCDM]+))?\)$/;
/** A source line with its range first, such as `I-II: Enchantment Table,`. */
const RANGE_FIRST_LINE =
  /^(?<from>[IVXLCDM]+)(?:-(?<to>[IVXLCDM]+))?: (?<name>.+?)(?<more>,?)$/;
/** The name a range-first line's trailing comma carries onto the next line. */
const CONTINUED_LINE = /^(?<name>.+?)(?<more>,?)$/;

/** Reads a line's range, which gives no levels when a numeral or its order is wrong. */
function levelsOf(fromNumeral: string, toNumeral: string) {
  const from = fromRoman(fromNumeral);
  const to = fromRoman(toNumeral);
  return from && to && from <= to ? { from, to } : undefined;
}

/**
 * Reads the source block from a book's lore: its first `Source:` or `Sources:` heading,
 * down to the next blank line. `IMPALING;2`'s lore repeats its block, so later ones are
 * not read.
 *
 * @param lore - The book's lore.
 * @returns Every line of the block in lore order, with its source when the line parses.
 */
function sourceBlockOf(lore: readonly string[]) {
  const heading = lore.findIndex((line) => /^Sources?:$/.test(line));
  if (heading < 0) {
    return [];
  }
  const block: { text: string; source?: SourceLine }[] = [];
  let open: ReturnType<typeof levelsOf>;
  const end = lore.indexOf('', heading);
  for (const text of lore.slice(heading + 1, end < 0 ? undefined : end)) {
    const { name, from, to, more } =
      (
        BULLETED_LINE.exec(text) ??
        RANGE_FIRST_LINE.exec(text) ??
        (open && CONTINUED_LINE.exec(text))
      )?.groups ?? {};
    const levels = from ? levelsOf(from, to ?? from) : open;
    block.push(
      name && levels ? { text, source: { name, ...levels } } : { text },
    );
    open = more ? levels : undefined;
  }
  return block;
}

/**
 * Reads the sources a book's lore names.
 *
 * @param lore - The book's lore.
 * @returns The lines of its source block that parse, or none without a block.
 */
export function sourceLinesOf(lore: readonly string[]): readonly SourceLine[] {
  return sourceBlockOf(lore).flatMap(({ source }) => source ?? []);
}

/**
 * Where a source name belongs:
 *
 * - `way`: its method, and the gates it states itself. `ids` are the catalog ids it
 *   names, an NPC or mobs: a drop from one or an offer by one already states this way, and
 *   their gates apply too, as `listedGatesOf` in `gates.ts` merges them.
 * - `upgrade`: an item applied to a tool, which raises an enchantment there, not on a
 *   book. It answers "how do I reach this level", so it makes no way.
 */
export type SourcePlace =
  | {
      kind: 'way';
      method: ListedMethod;
      ids: readonly string[];
      tags: readonly EventTag[];
    }
  | { kind: 'upgrade' };

const at = (
  method: ListedMethod,
  ids: readonly string[] = [],
  tags: readonly EventTag[] = [],
): SourcePlace => ({ kind: 'way', method, ids, tags });
const npc = (id: string) => at('npcShopsAndTrades', [id]);

const UPGRADE_ITEMS = [
  "A Beginner's Guide to Pesthunting",
  'Chain of the End Times',
  'Distant Echo',
  'Enchanted Turbo Gourd',
  'End Stone Idol',
  'Ensnared Snail',
  'Fateful Stinger',
  "Forest's Favor",
  'Gold Bottle Cap',
  'Golden Bounty',
  'Nature Spirit',
  'Octopus Tendril',
  'Pointy Eye',
  'Prickly Creeper',
  'Severed Hand',
  'Severed Pincer',
  'Silex',
  'Troubled Bubble',
  'Turbo Gourd',
  'Vibrant Coral',
  'Water Hyacinth',
];

/**
 * Every source name a book's lore writes, exactly, and its place. Exact names keep
 * "Fishing" from matching the Fishing Merchant and "Kuudra" from matching Kuudra's NPCs.
 * A Make › Crafting row needs no ids, because any craft of the book repeats it.
 */
export const SOURCE_PLACES: ReadonlyMap<string, SourcePlace> = new Map([
  ['Fireproof Witch', at('mobDrops', ['FIREPROOF_WITCH_SC'])],
  ['Bayou Sludge', at('mobDrops', ['BAYOU_SLUDGE_SC'])],
  [
    'Chillblade and Chillshot',
    at('mobDrops', ['CHILLBLADE_MONSTER', 'CHILLSHOT_MONSTER']),
  ],
  ['Beetle Pest', at('mobDrops', ['BEETLE_CREATURE'])],
  ['Lunar Moth Pest', at('mobDrops', ['LUNAR_MOTH_CREATURE'])],
  ['Barbarian Duke X', at('mobDrops', ['BARBARIAN_DUKE_X_MINIBOSS'])],
  ['Mage Outlaw', at('mobDrops', ['MAGE_OUTLAW_MINIBOSS'])],
  ['End Stone Protector', at('mobDrops', ['END_STONE_PROTECTOR_BOSS'])],
  // The event carries its own gate, so the row stays gated in a catalog without the mob.
  [
    'Mythological Event',
    at('mobDrops', ['MINOS_INQUISITOR_MONSTER'], [perk('Mythological Ritual')]),
  ],
  // Its mob's Mythological type gates it too; the row carries the gate itself, as the
  // event's row does, so it stays gated in a catalog without the mob.
  ['Sphinx', at('mobDrops', ['SPHINX_MONSTER'], [perk('Mythological Ritual')])],
  // Names the seller of its other books, whose gate is this event.
  ['Spooky Festival', at('mobDrops', ['FEAR_MONGERER_NPC'])],
  ['Shiny Pigs', at('mobDrops', ['SHINY_PIG_CREATURE'])],
  [
    'Tarantula Broodfather',
    at('slayers', [
      'TARANTULA_BROODFATHER_3_BOSS',
      'TARANTULA_BROODFATHER_4_BOSS',
      'TARANTULA_BROODFATHER_5_BOSS',
    ]),
  ],
  [
    'Sven Packmaster',
    at('slayers', [
      'SVEN_PACKMASTER_3_BOSS',
      'SVEN_PACKMASTER_4_BOSS',
      'SVEN_PACKMASTER_5_BOSS',
    ]),
  ],
  ['Inferno Demonlord', at('slayers', ['INFERNO_DEMONLORD_4_BOSS'])],
  [
    'Voidgloom Seraph',
    at('slayers', ['VOIDGLOOM_SERAPH_3_BOSS', 'VOIDGLOOM_SERAPH_4_BOSS']),
  ],
  ['Riftstalker Bloodfiend', at('slayers')],
  ['Catacombs', at('dungeons', ['NECRON_BOSS'])],
  [
    'Frozen Corpses',
    at('glaciteMineshafts', [
      'SKYBLOCK_CORPSE_TUNGSTEN',
      'SKYBLOCK_CORPSE_UMBER',
      'SKYBLOCK_CORPSE_VANGUARD',
    ]),
  ],
  [
    'Fishing',
    at('gathering', [
      'ABYSSAL_MINER_SC',
      'BAYOU_SLUDGE_SC',
      'CARROT_KING_SC',
      'CATFISH_SC',
      'MAGMA_PILLAR_SC',
      'PYROCLASTIC_WORM_SC',
      'REINDRAKE_SC',
      'RIDER_OF_THE_DEEP_SC',
      'SEA_LEECH_SC',
      'THUNDER_SC',
    ]),
  ],
  [
    'Tree Gifts',
    at('treeGifts', [
      'SKYBLOCK_FIG_TREE_GIFTS',
      'SKYBLOCK_HELIX_TREE_GIFTS',
      'SKYBLOCK_MANGROVE_TREE_GIFTS',
    ]),
  ],
  ['Kuudra', at('kuudra')],
  ['Crystal Nucleus', at('crystalNucleus')],
  ['Fossil Excavation', at('fossilExcavator')],
  ['Librarian Garden Visitor', at('gardenVisitors')],
  ['Ravenous Rhino Garden Visitor', at('gardenVisitors')],
  ['Experiments', at('experimentationTable')],
  ["Jacob's Farming Contest", at('contests')],
  [
    'Raffle of the Century',
    at('contests', [], [when('Raffle of the Century')]),
  ],
  ['Mining Events', at('miningEvents')],
  ['Bazaar', at('bazaarAndAuctionHouse')],
  ['Pearl Dealer', npc('PEARL_DEALER_NPC')],
  ['SkyMart', npc('SKYMART_NPC')],
  ['Anita', npc('ANITA_NPC')],
  // One NPC: the Melancholic Viking becomes the Joyful Viking, whose shop this is.
  ['Melancholic Viking', npc('JOYFUL_VIKING_NPC')],
  ['Frozen Alex', npc('FROZEN_ALEX_NPC')],
  ["Agatha's Shop (Level 3+)", npc('AGATHA_NPC')],
  ['Junker Joel', npc('JUNKER_JOEL_NPC')],
  ["Miria's Shop (Level 3+)", npc('MIRIA_NPC')],
  ['Mollim', npc('MOLLIM_NPC')],
  ["Nemo's Shop", npc('NEMO_NPC')],
  ['Vargul', npc('VARGUL_NPC')],
  ['Lukas the Aquarist', npc('LUKAS_THE_AQUARIST_NPC')],
  ['Old Shaman Nyko', npc('OLD_SHAMAN_NYKO_NPC')],
  ["Einary's Shop", npc('EINARY_NPC')],
  ['Tyashoi Alchemist', npc('TYASHOI_ALCHEMIST_NPC')],
  ['Rusty', npc('RUSTY_NPC')],
  ['Community Shop', npc('ELIZABETH_NPC')],
  ['Grand Bakery', npc('FEAST_BAKER_SCOTT_NPC')],
  ['Season of Jerry', npc('EINARY_NPC')],
  // Archie sells for Safari Essence.
  ['Safari Essence Shop', npc('ARCHIE_NPC')],
  ['Regalia Room', at('npcShopsAndTrades')],
  // The Mirrorverse's NPC sells the bundle these books come in.
  ['Rift Mirrorverse', at('npcShopsAndTrades')],
  ['Dark Auction', at('darkAuction')],
  // His Darker Auctions perk adds these books, so a gate names it rather than him.
  ['Scorpius', at('darkAuction', [], [perk('Darker Auctions')])],
  ['Crafting Recipe', at('crafting')],
  // A collection line names the unlock of the book's craft, so it is that craft.
  ['Chili Pepper Collection', at('crafting')],
  ['Gemstone Collection', at('crafting')],
  ['Sea Lumies Collection', at('crafting')],
  ['Moonflower Collection', at('crafting')],
  ['Hemovibe Collection', at('crafting')],
  ['Cocoa Beans Collection', at('crafting')],
  ['Ice Collection', at('crafting')],
  ['Pufferfish Collection', at('crafting')],
  ['Enchantment Table', at('enchantmentTable')],
  ...UPGRADE_ITEMS.map((name): [string, SourcePlace] => [
    name,
    { kind: 'upgrade' },
  ]),
]);

/**
 * Finds the lines of a book's source block that have no place: ones that don't parse, and
 * ones naming a source {@link SOURCE_PLACES} lacks. The importer fails on them, so a new
 * name is classified by hand rather than left out of `itemWays`.
 *
 * @param lore - The book's lore.
 * @returns Those lines as the lore writes them.
 */
export function unplacedSourceLines(
  lore: readonly string[],
): readonly string[] {
  return sourceBlockOf(lore).flatMap(({ text, source }) =>
    source && SOURCE_PLACES.has(source.name) ? [] : text,
  );
}
