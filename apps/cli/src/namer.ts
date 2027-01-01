// How emerald names items, for the commands' text and the interactive mode alike: by shown
// name, plus what tells it apart when another item anywhere in the catalog shares that name.
// Whether a name is shared is a fixed fact of the id, so an item reads the same everywhere.
import type { ItemCatalog, Rarity } from '@r0cksolid/emerald-core'
import type { NpcRecipe } from '@r0cksolid/emerald-core/npcs'
import { style } from './style.ts'

/** What a namer looks up: names, rarities and shared names, and where an NPC stands. */
export type NameLookups = Pick<ItemCatalog, 'summaryOf' | 'sharesName' | 'npcs'>

/** How a line names an item, such as a namer's `named`. */
export type Name = (id: string) => string

/** How a namer styles its parts; the commands pass the terminal's, the view its theme's. */
export type NameStyles = {
  /** An item's shown name, bold on a title; the interactive mode colours it by rarity. */
  readonly name: (text: string, rarity: Rarity, bold: boolean) => string
  /** What tells an item apart from others of its name, and the id on a title. */
  readonly aside: (text: string) => string
}

/** A rarity as players write it, such as `Legendary` or `Very Special`. */
export const rarityName = (rarity: Rarity) =>
  rarity
    .split('_')
    .map((word) => word.charAt(0) + word.slice(1).toLowerCase())
    .join(' ')

/**
 * A mob or seller, then its island when the data has one, such as `Sanger · Torrhus
 * Canyon`; with none, the name alone.
 */
export const placed = (name: string, island: string | undefined) =>
  island === undefined ? name : `${name} · ${island}`

/**
 * Binds the naming helpers to a catalog and styles. `named` is how text names an item, and
 * `bolded` is the same in bold, heading a page; `titled` heads a screen or an answer with
 * the item, its id after it. `seller` names an NPC offer's seller where it stands.
 *
 * @param catalog - Where names, rarities and shared names come from, and where an NPC
 * stands.
 * @param styles - How the name and what follows it are styled.
 */
export function namerOf(catalog: NameLookups, styles: NameStyles) {
  /** An item's shown name; its id when the catalog lacks it. */
  const nameOf = (id: string) => catalog.summaryOf(id)?.displayName ?? id

  const rarityOf = (id: string): Rarity => catalog.summaryOf(id)?.rarity ?? 'UNKNOWN'

  const isPet = (id: string) => catalog.summaryOf(id)?.category === 'pet'

  /** A pet's rarity, after its name. */
  const petRarity = (id: string) => ` ${styles.aside(`· ${rarityName(rarityOf(id))}`)}`

  /**
   * An item's shown name, then what tells it apart when another item shares the name: a
   * pet's rarity (`Bat · Legendary`), else its id (`Adaptive Belt  ADAPTIVE_BELT`).
   */
  function shown(id: string, bold: boolean): string {
    const name = styles.name(nameOf(id), rarityOf(id), bold)
    if (!catalog.sharesName(id)) {
      return name
    }
    return isPet(id) ? name + petRarity(id) : `${name}  ${styles.aside(id)}`
  }

  /**
   * An item as a title: its shown name in bold, a shared pet name's rarity, then its id
   * unless the name is the same, such as TNT's.
   */
  function titled(id: string): string {
    const rarity = isPet(id) && catalog.sharesName(id) ? petRarity(id) : ''
    const aside = nameOf(id) === id ? '' : `  ${styles.aside(id)}`
    return `${styles.name(nameOf(id), rarityOf(id), true)}${rarity}${aside}`
  }

  return {
    nameOf,
    rarityOf,
    named: (id: string) => shown(id, false),
    bolded: (id: string) => shown(id, true),
    titled,
    /** An NPC offer's seller, then the island it stands on, such as `Pearl Dealer · Hub`. */
    seller: ({ id, displayName }: NpcRecipe['seller']) => placed(displayName, catalog.npcs.get(id)?.place?.island),
  }
}

/** The naming helpers, as {@link namerOf} binds them. */
export type Namer = ReturnType<typeof namerOf>

/** A namer for the commands' text: a plain name, bold on a title, and a dim aside. */
export const textNamer = (catalog: NameLookups) =>
  namerOf(catalog, {
    name: (text, _rarity, bold) => (bold ? style.title(text) : text),
    aside: style.dim,
  })
