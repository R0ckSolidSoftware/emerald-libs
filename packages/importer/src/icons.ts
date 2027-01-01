import { Buffer } from 'node:buffer'
import { errorMessage } from './errors.ts'
import { colorOf, local } from './minecraft/definitions.ts'
import type { LayerTint } from './minecraft/definitions.ts'
import { resolveDefinition } from './minecraft/recipes.ts'
import type { RenderingRecipe } from './minecraft/recipes.ts'
import type { Resources } from './minecraft/resources.ts'
import { textOf } from './neu.ts'
import type { NeuItemFile } from './neu.ts'

/** The fields of a NEU item file that say how the game draws it. */
export type IconFields = Partial<Pick<NeuItemFile, 'itemid' | 'damage' | 'nbttag'>>

/** The sixteen colours in the order 1.8 damage values count them, from white. */
const COLORS = [
  'white',
  'orange',
  'magenta',
  'light_blue',
  'yellow',
  'lime',
  'pink',
  'gray',
  'light_gray',
  'cyan',
  'purple',
  'blue',
  'brown',
  'green',
  'red',
  'black',
]

/**
 * Modern ids of 1.8 items whose damage value picks a variant, in damage order.
 *
 * @remarks
 * A map, because the key is text from a NEU file. Only the families NEU's items use are
 * listed; they come from the pre-1.13 data values, with the names 1.14 gave the dyes.
 */
const BY_DAMAGE = new Map<string, ReadonlyArray<string>>([
  [
    'dye',
    [
      'ink_sac',
      'red_dye',
      'green_dye',
      'cocoa_beans',
      'lapis_lazuli',
      'purple_dye',
      'cyan_dye',
      'light_gray_dye',
      'gray_dye',
      'pink_dye',
      'lime_dye',
      'yellow_dye',
      'light_blue_dye',
      'magenta_dye',
      'orange_dye',
      'bone_meal',
    ],
  ],
  ['stained_hardened_clay', COLORS.map((color) => `${color}_terracotta`)],
  [
    'red_flower',
    [
      'poppy',
      'blue_orchid',
      'allium',
      'azure_bluet',
      'red_tulip',
      'orange_tulip',
      'white_tulip',
      'pink_tulip',
      'oxeye_daisy',
    ],
  ],
  ['double_plant', ['sunflower', 'lilac', 'tall_grass', 'large_fern', 'rose_bush', 'peony']],
  ['fish', ['cod', 'salmon', 'tropical_fish', 'pufferfish']],
  ['coal', ['coal', 'charcoal']],
  ['golden_apple', ['golden_apple', 'enchanted_golden_apple']],
])

/** Modern ids of 1.8 items that were renamed without variants. */
const RENAMED = new Map<string, string>([
  ['boat', 'oak_boat'],
  ['deadbush', 'dead_bush'],
  ['firework_charge', 'firework_star'],
  ['fireworks', 'firework_rocket'],
  ['mob_spawner', 'spawner'],
  ['monster_egg', 'infested_stone'],
  ['noteblock', 'note_block'],
  ['record_cat', 'music_disc_cat'],
  ['yellow_flower', 'dandelion'],
])

/**
 * Liquid colours of 1.8 potions by the effect in the low four bits of their damage value,
 * using the game's current effect colours. Damage 0 is a water bottle, which keeps the
 * jar's default.
 */
const POTION_COLORS = new Map<number, string>([
  [1, '#cd5cab'], // regeneration
  [2, '#33ebff'], // speed
  [3, '#ff9900'], // fire resistance
  [4, '#87a363'], // poison
  [5, '#f82423'], // instant health
  [6, '#c2ff66'], // night vision
  [8, '#484d48'], // weakness
  [9, '#ffc700'], // strength
  [10, '#8bafe0'], // slowness
  [11, '#fdff84'], // leaping
  [12, '#a9656a'], // harming
  [13, '#98dac0'], // water breathing
  [14, '#f6f6f6'], // invisibility
])

/**
 * Reads the skin hash of a player head from its stored texture property.
 *
 * @remarks
 * The property is base64 JSON naming the skin's URL on `textures.minecraft.net`. Some
 * decode to JSON with unquoted keys, so the hash is matched rather than parsed.
 *
 * @param nbt - The item's stringified NBT.
 * @returns The hash, or `undefined` when the head has no skin.
 */
function skinOf(nbt: string): string | undefined {
  const value = /\bValue:"([A-Za-z0-9+/=]+)"/.exec(nbt)?.[1]
  if (value === undefined) {
    return undefined
  }
  const decoded = Buffer.from(value, 'base64').toString('utf8')
  return /textures\.minecraft\.net\/texture\/([0-9a-f]{1,64})\b/.exec(decoded)?.[1]
}

/** Finds the vanilla fallback independently of a custom ItemModel. */
function legacyIdOf({ itemid, damage = 0 }: IconFields): string | undefined {
  const legacy = itemid === undefined ? undefined : local(textOf('itemid', itemid))
  if (legacy === undefined || legacy === '' || legacy.includes(':')) {
    return undefined
  }
  const variants = BY_DAMAGE.get(legacy)
  const variant = variants?.find((_, index) => String(index) === String(damage))
  // A damage such as `length` names a property of the list that is no item.
  if (variants && variant === undefined && String(damage) in variants) {
    return undefined
  }
  return variant ?? RENAMED.get(legacy) ?? legacy
}

/** Resolves a source tint using the item's NBT or legacy potion damage. */
function tintColor(tint: LayerTint, { damage = 0, nbttag }: IconFields): string {
  switch (tint.kind) {
    case 'dye': {
      const color = /\bcolor:(-?\d+)\b/.exec(String(nbttag ?? ''))?.[1]
      return color === undefined ? tint.default : colorOf(Number(color))
    }
    case 'potion':
      return POTION_COLORS.get(Number(damage) & 15) ?? tint.default
    case 'fixed':
      return tint.color
  }
}

/** Build-only resolution; geometry is never placed in the current display descriptor. */
export type ResolvedIcon =
  | { kind: 'generated'; recipe: RenderingRecipe }
  | { kind: 'head'; skin: string }
  | { kind: 'none' }
export type IconResolution = { icon: ResolvedIcon; fallbackReason?: string }

/** Resolves a catalogue definition and replaces source tints with actual item colours. */
function generatedIcon(id: string, file: IconFields, resources: Resources): ResolvedIcon {
  const recipe = resolveDefinition(id, resources)
  if (recipe.parts.length === 0) {
    return { kind: 'none' }
  }
  const fixedTint = (tint: LayerTint): LayerTint => ({
    kind: 'fixed',
    color: tintColor(tint, file),
  })
  return {
    kind: 'generated',
    recipe: {
      ...recipe,
      parts: recipe.parts.every((part) => part.kind === 'sprite')
        ? recipe.parts.map((part) => ({
            ...part,
            layers: part.layers.map((layer) => ({
              ...layer,
              ...(layer.tint && { tint: fixedTint(layer.tint) }),
            })),
          }))
        : recipe.parts.map((part) => ({
            ...part,
            tints: part.tints.map(fixedTint),
          })),
    },
  }
}

/**
 * Resolves supported official models before vanilla or remote-head fallbacks.
 * This pure reader never acquires a skin; build mappings become finished display descriptors.
 *
 * @throws Error when it needs the item id, and that is not text.
 */
export function resolveIcon(file: IconFields, resources: Resources): IconResolution {
  const custom = /\bItemModel:"([^"]+)"/.exec(String(file.nbttag ?? ''))?.[1]
  let fallbackReason: string | undefined
  if (custom !== undefined) {
    try {
      return { icon: generatedIcon(custom, file, resources) }
    } catch (error) {
      fallbackReason = errorMessage(error)
    }
  }
  if (file.itemid !== undefined && local(textOf('itemid', file.itemid)) === 'skull' && file.damage === 3) {
    const skin = skinOf(String(file.nbttag ?? ''))
    return {
      icon: skin === undefined ? { kind: 'none' } : { kind: 'head', skin },
      ...(fallbackReason && { fallbackReason }),
      ...(skin === undefined &&
        !fallbackReason && {
          fallbackReason: 'Player head has no usable skin hash.',
        }),
    }
  }
  const vanilla = legacyIdOf(file)
  if (vanilla !== undefined) {
    try {
      return {
        icon: generatedIcon(vanilla, file, resources),
        ...(fallbackReason && { fallbackReason }),
      }
    } catch (error) {
      const reason = errorMessage(error)
      fallbackReason = fallbackReason ? `${fallbackReason} Vanilla fallback: ${reason}` : reason
    }
  }
  return {
    icon: { kind: 'none' },
    fallbackReason: fallbackReason ?? 'Item has no usable vanilla model or head.',
  }
}
