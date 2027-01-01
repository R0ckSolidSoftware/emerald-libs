// Places: the island a mob or NPC is on, and where an NPC stands. NEU gives islands by
// id; the snapshot keeps the names NEU gives them, so each name has one record.
import { z } from 'zod';
import { IslandIdSchema } from './model.ts';
import { IdSchema } from './shared/schema.ts';

/** Each island's shown name, by its id, as NEU's `constants/islands.json` names it. */
export const IslandTableSchema = z.record(z.string(), z.string().min(1));

/** A block position on an island. */
const CoordinatesSchema = z.strictObject({
  x: z.number(),
  y: z.number(),
  z: z.number(),
});
export type Coordinates = z.infer<typeof CoordinatesSchema>;

/** Where an NPC stands, as the snapshot stores it; only an NPC NEU places has one. */
export const NpcRecordSchema = z.strictObject({
  /** The NPC's item id. */
  id: IdSchema,
  islandId: IslandIdSchema,
  /** Only when NEU gives all three. */
  coordinates: CoordinatesSchema.exactOptional(),
});
export type NpcRecord = z.infer<typeof NpcRecordSchema>;

/**
 * Where an NPC stands, as the catalog answers it: its island's shown name, or the island's
 * id when the snapshot has no name for it, and its coordinates when NEU gives them.
 */
export type NpcPlace = {
  island: string;
  coordinates?: Coordinates;
};
