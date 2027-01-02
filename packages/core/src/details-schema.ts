import { z } from 'zod'
import { LoreDetailsSchema } from './modules/items/schema.ts'
import { PetLevelsSchema } from './modules/pets/schema.ts'

/**
 * An item's lore read into structure, as {@link LoreDetailsSchema} has it. `pet`, present only
 * on a pet whose text holds placeholders, gives their values, so a page fills them in at any
 * level of the pet's range.
 */
export const ItemDetailsSchema = z.strictObject({
  ...LoreDetailsSchema.shape,
  pet: PetLevelsSchema.exactOptional(),
})
export type ItemDetails = z.infer<typeof ItemDetailsSchema>
