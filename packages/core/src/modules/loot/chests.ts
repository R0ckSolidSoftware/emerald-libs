// The reward chests by name and place, and the order they are shown in.
import type { Chest } from './schema.ts'

/** The Catacombs' reward chests, cheapest first. */
export const DUNGEON_CHESTS = ['Wood', 'Gold', 'Diamond', 'Emerald', 'Obsidian', 'Bedrock'] as const

/** Kuudra's tiers, easiest first. */
export const KUUDRA_TIERS = ['Basic', 'Hot', 'Burning', 'Fiery', 'Infernal'] as const
export type KuudraTier = (typeof KUUDRA_TIERS)[number]

/** Each Kuudra tier's chests. */
export const KUUDRA_CHESTS = ['Free', 'Paid'] as const

/** The chest a row or chest names, without a row's other fields. */
export function chestOf(named: Chest): Chest {
  switch (named.kind) {
    case 'dungeon': {
      const { kind, floor, masterMode, chest } = named
      return { kind, floor, masterMode, chest }
    }
    case 'kuudra': {
      const { kind, tier, chest } = named
      return { kind, tier, chest }
    }
  }
}

/** Where a chest comes in its kind's order: the place it is opened at, then the chest. */
export function chestOrder(named: Chest): number {
  switch (named.kind) {
    case 'dungeon': {
      const place = named.floor * 2 + Number(named.masterMode)
      return place * DUNGEON_CHESTS.length + DUNGEON_CHESTS.indexOf(named.chest)
    }
    case 'kuudra': {
      const place = KUUDRA_TIERS.indexOf(named.tier)
      return place * KUUDRA_CHESTS.length + KUUDRA_CHESTS.indexOf(named.chest)
    }
  }
}
