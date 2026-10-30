// The sources an enchanted book's lore names: reading its block, and the hand-kept table
// that gives each source name its place in the taxonomy.
import { Type, type Static } from 'typebox';
import { fromRoman } from './family.ts';
import { perk, when, type EventTag } from './events.ts';
import type { ListedMethod } from './ways.ts';

/**
 * A way the lore names and nothing else states: the source's name as the lore writes it,
 * such as `Miria's Shop (Level 3+)`. It has no odds, costs or inputs, because the lore
 * gives none.
 */
export const ListedSourceSchema = Type.Object(
  { kind: Type.Literal('listed'), name: Type.String({ minLength: 1 }) },
  { additionalProperties: false },
);
export type ListedSource = Static<typeof ListedSourceSchema>;

/** One line of a source block: the source's name and the levels it gives, both included. */
type SourceLine = { name: string; from: number; to: number };

/** A bulleted source line, the range last, such as ` - Catacombs (I-V)`. */
const BULLETED_LINE =
  /^ - (?<name>.+) \((?<from>[IVXLCDM]+)(?:-(?<to>[IVXLCDM]+))?\)$/;
/** A source line with its range first, such as `I-II: Enchantment Table,`. */
const RANGE_FIRST_LINE =
  /^(?<from>[IVXLCDM]+)(?:-(?<to>[IVXLCDM]+))?: (?<name>.+?)(?<more>,?)$/;
/** The name a range-first line's trailing comma carries onto the next line. */
const CONTINUED_LINE = /^(?<name>.+?)(?<more>,?)$/;

/**
 * Reads the source block from a book's lore: its first `Source:` or `Sources:` heading,
 * down to the next blank line. `IMPALING;2`'s lore repeats its block, so later ones are
 * not read.
 *
 * @param lore - The book's lore.
 * @returns Its lines in lore order, or none without a block.
 */
export function sourceLinesOf(lore: readonly string[]): readonly SourceLine[] {
  const heading = lore.findIndex((line) => /^Sources?:$/.test(line));
  if (heading < 0) return [];
  const lines: SourceLine[] = [];
  let open: Pick<SourceLine, 'from' | 'to'> | undefined;
  const end = lore.indexOf('', heading);
  for (const line of lore.slice(heading + 1, end < 0 ? undefined : end)) {
    const { name, from, to, more } =
      (
        BULLETED_LINE.exec(line) ??
        RANGE_FIRST_LINE.exec(line) ??
        (open && CONTINUED_LINE.exec(line))
      )?.groups ?? {};
    const levels = from
      ? { from: fromRoman(from), to: fromRoman(to ?? from) }
      : open;
    if (!name || !levels) continue;
    lines.push({ name, ...levels });
    open = more ? levels : undefined;
  }
  return lines;
}

/**
 * Where a source name belongs:
 *
 * - `way`: its method, and the gates it states itself. `ids` are the catalog ids it
 *   names, an NPC or mobs: a drop from one or an offer by one already states this way, and
 *   a named NPC's gate applies too.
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
  'Octopus Tendril',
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
  [
    'Smoldering Blazes',
    at('mobDrops', ['SMOLDERING_BLAZE_MONSTER', 'MILLENIA_AGED_BLAZE_MONSTER']),
  ],
  ['Beetle Pest', at('mobDrops', ['PEST_BEETLE_MONSTER'])],
  ['Lunar Moth Pest', at('mobDrops', ['PEST_LUNAR_MOTH_MONSTER'])],
  ['Locust Pests', at('mobDrops', ['PEST_LOCUST_MONSTER'])],
  [
    'Mythological Event',
    at('mobDrops', ['MINOS_INQUISITOR_MONSTER'], [perk('Mythological Ritual')]),
  ],
  // Names the seller of its other books, whose gate is this event.
  ['Spooky Festival', at('mobDrops', ['FEAR_MONGERER_NPC'])],
  ['Shiny Pigs', at('mobDrops', ['SHINY_ORB'])],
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
    at('slayers', ['SVEN_PACKMASTER_3_BOSS', 'SVEN_PACKMASTER_4_BOSS']),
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
      'BAYOU_SLUDGE_SC',
      'CARROT_KING_SC',
      'CATFISH_SC',
      'DEEP_SEA_PROTECTOR_SC',
      'GUARDIAN_DEFENDER_SC',
      'MAGMA_PILLAR_SC',
      'PYROCLASTIC_WORM_SC',
      'REINDRAKE_SC',
      'RIDER_OF_THE_DEEP_SC',
      'SEA_LEECH_SC',
      'THUNDER_SC',
      'ZOMBIE_MINER_SC',
    ]),
  ],
  [
    'Tree Gifts',
    at('gathering', [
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
  ['Regalia Room', at('npcShopsAndTrades')],
  // The Mirrorverse's NPC sells the bundle these books come in.
  ['Rift Mirrorverse', at('npcShopsAndTrades')],
  ['Dark Auction', at('darkAuction')],
  // His Darker Auctions perk adds these books, so a gate names it rather than him.
  ['Scorpius', at('darkAuction', [], [perk('Darker Auctions')])],
  ['Crafting Recipe', at('crafting')],
  ['Chili Pepper Collection', at('crafting')],
  ['Gemstone Collection', at('crafting')],
  ['Sea Lumies Collection', at('crafting')],
  ['Moonflower Collection', at('crafting')],
  ['Hemovibe Collection', at('crafting')],
  ['Cocoa Beans Collection', at('crafting')],
  ['Ice Collection', at('crafting')],
  ['Enchantment Table', at('enchantmentTable')],
  ...UPGRADE_ITEMS.map((name): [string, SourcePlace] => [
    name,
    { kind: 'upgrade' },
  ]),
]);
