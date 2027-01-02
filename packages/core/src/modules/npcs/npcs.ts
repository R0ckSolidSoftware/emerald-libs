import type { DeepReadonly } from '../../shared/deep-readonly.ts'
import { groupBy } from '../../shared/group-by.ts'
import { once } from '../../shared/once.ts'
import { costItems } from '../../shared/recipe.ts'
import type { NpcRecipe, NpcRecord, NpcsData } from './schema.ts'

/** Where an NPC stands: its island's shown name, and its coordinates when NEU gives them. */
export type NpcPlace = Pick<NpcRecord, 'island' | 'coordinates'>

/** An NPC: where it stands, when NEU places it, and what it sells. */
export type Npc = {
  /** The NPC's item id. */
  id: string
  place?: NpcPlace
  /** In the data's order; empty for an NPC that sells nothing. */
  offers: ReadonlyArray<NpcRecipe>
}

/**
 * Lookups over the NPCs and their offers. Results are shared with every caller; they are
 * read-only types, not frozen objects.
 */
export type Npcs = {
  /** Every NPC that has a place, in the data's order, then those that only sell. */
  readonly all: () => DeepReadonly<Array<Npc>>
  /** One NPC, or `undefined` for an id that is no NPC with a place or an offer. */
  readonly get: (npcId: string) => DeepReadonly<Npc> | undefined
  /** Every offer that sells the item, in the data's order. */
  readonly offersFor: (itemId: string) => DeepReadonly<Array<NpcRecipe>>
  /** Every offer whose costs include the item, each once, in the data's order. */
  readonly offersUsing: (itemId: string) => DeepReadonly<Array<NpcRecipe>>
}

/**
 * Builds the NPCs' lookups, each index on first use.
 *
 * @param records - The content of `npcs.json`, which the importer checked. The lookups trust
 * it, so other records must pass `NpcsDataSchema`, and no two places may share an id.
 */
export function createNpcs({ places, offers }: Omit<NpcsData, 'schemaVersion'>): Npcs {
  const npcs = once(() => {
    const byId = new Map(places.map((place) => [place.id, place]))
    const bySeller = groupBy(offers, ({ seller }) => [seller.id])
    return new Map(
      [...byId.keys(), ...bySeller.keys()].map((id): [string, Npc] => {
        const { island, coordinates } = byId.get(id) ?? {}
        return [
          id,
          {
            id,
            ...(island !== undefined && { place: { island, ...(coordinates && { coordinates }) } }),
            offers: bySeller.get(id) ?? [],
          },
        ]
      }),
    )
  })
  const all = once(() => [...npcs().values()])
  const byOutput = once(() => groupBy(offers, ({ output }) => [output]))
  const byCost = once(() => groupBy(offers, costItems))
  return {
    all,
    get: (npcId) => npcs().get(npcId),
    offersFor: (itemId) => byOutput().get(itemId) ?? [],
    offersUsing: (itemId) => byCost().get(itemId) ?? [],
  }
}
