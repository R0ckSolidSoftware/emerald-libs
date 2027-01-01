import { z } from 'zod';
import { HypixelReleaseSchema, MetaSchema } from '@r0cksolid/emerald-core';
import type { HypixelRelease, Meta } from '@r0cksolid/emerald-core';
import { fits } from './checked.ts';
import { byCheckout } from './data-sources.ts';
import type { CheckoutSourceId } from './data-sources.ts';
import type { MinecraftRelease } from './minecraft/jar.ts';
import type { UnifontRelease } from './minecraft/unifont.ts';

/**
 * A full commit ID. A recorded revision must be one: a branch name or a short ID would
 * fetch whatever it names now, not the revision the data came from.
 */
const CommitSchema = z.string().regex(/^[0-9a-f]{40}$/);

const WikiSchema = MetaSchema.shape.wiki;

/**
 * The pins and source revisions the committed meta records; the other fields are not read.
 */
const RecordedSchema = z.object({
  minecraft: MetaSchema.shape.minecraft,
  hypixel: HypixelReleaseSchema,
  unifont: MetaSchema.shape.unifont,
  collections: MetaSchema.shape.collections,
  itemsResource: MetaSchema.shape.itemsResource,
  // A meta written before the import read mob health records no tables of mobs.
  wiki: z.object({
    ...WikiSchema.shape,
    mobs: WikiSchema.shape.mobs.exactOptional(),
  }),
  skipped: MetaSchema.shape.skipped,
  ...byCheckout(['revision'], () => CommitSchema),
});

/** The official sources an import reads, by their pins. */
export type OfficialPins = {
  release: MinecraftRelease;
  hypixel: HypixelRelease;
  unifont: UnifontRelease;
};

/**
 * Reads every input the committed meta records, so a change to the importer can be re-run
 * against the same inputs and reviewed as a data diff.
 *
 * @param meta - The committed `snapshot.meta.json`, parsed.
 * @returns The recorded Minecraft release, Hypixel pack, Unifont, collections resource,
 * items resource, wiki pages and wiki tables, its skipped entries, and the revision of
 * each checkout source.
 * @throws Error when the meta records no usable Minecraft, Hypixel, Unifont, collections,
 * items resource or wiki pin, or does not record a full commit ID for each checkout source.
 */
export function recordedPins(meta: unknown): OfficialPins & {
  collections: Meta['collections'];
  itemsResource: Meta['itemsResource'];
  wiki: Pick<Meta['wiki'], 'pages'> & Partial<Pick<Meta['wiki'], 'mobs'>>;
  skipped: Meta['skipped'];
  revisions: Readonly<Record<CheckoutSourceId, string>>;
} {
  if (!fits(RecordedSchema, meta)) {
    throw new Error('The committed snapshot.meta.json records no usable pins.');
  }
  return {
    release: meta.minecraft,
    hypixel: meta.hypixel,
    unifont: meta.unifont,
    collections: meta.collections,
    itemsResource: meta.itemsResource,
    wiki: meta.wiki,
    skipped: meta.skipped,
    revisions: byCheckout(['id'], (source) => meta[source.meta.revision]),
  };
}
