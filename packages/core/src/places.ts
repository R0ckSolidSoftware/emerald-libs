// Places: the island a mob or NPC is on, and where an NPC stands. NEU gives islands by
// id; the snapshot keeps the names NEU gives them, so each name has one record.
import { Type } from 'typebox';
import type { Static } from 'typebox';
import { IdSchema, IslandIdSchema } from './model.ts';

/** Each island's shown name, by its id, as NEU's `constants/islands.json` names it. */
export const IslandTableSchema = Type.Record(
  Type.String(),
  Type.String({ minLength: 1 }),
);

/** A block position on an island. */
const CoordinatesSchema = Type.Object(
  { x: Type.Number(), y: Type.Number(), z: Type.Number() },
  { additionalProperties: false },
);
export type Coordinates = Static<typeof CoordinatesSchema>;

/** Where an NPC stands, as the snapshot stores it; only an NPC NEU places has one. */
export const NpcRecordSchema = Type.Object(
  {
    /** The NPC's item id. */
    id: IdSchema,
    islandId: IslandIdSchema,
    /** Only when NEU gives all three. */
    coordinates: Type.Optional(CoordinatesSchema),
  },
  { additionalProperties: false },
);
export type NpcRecord = Static<typeof NpcRecordSchema>;

/**
 * Where an NPC stands, as the catalog answers it: its island's shown name, or the island's
 * id when the snapshot has no name for it, and its coordinates when NEU gives them.
 */
export type NpcPlace = {
  island: string;
  coordinates?: Coordinates;
};
