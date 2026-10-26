import { Type } from 'typebox';
import { Value } from 'typebox/value';
import {
  HypixelReleaseSchema,
  MetaSchema,
  type HypixelRelease,
} from '@grind/core';
import type { MinecraftRelease } from './minecraft/jar.ts';
import type { UnifontRelease } from './minecraft/unifont.ts';

/**
 * A full commit ID. A recorded revision must be one: a branch name or a short ID would
 * fetch whatever it names now, not the revision the data came from.
 */
const CommitSchema = Type.String({ pattern: '^[0-9a-f]{40}$' });

/**
 * The pins and source revisions the committed meta records. Unifont is optional, since a
 * meta written before Unifont glyphs has none; the other fields are not read.
 */
const RecordedSchema = Type.Object({
  minecraft: MetaSchema.properties.minecraft,
  hypixel: HypixelReleaseSchema,
  unifont: Type.Optional(MetaSchema.properties.unifont),
  neuRevision: CommitSchema,
  skyshardsRevision: CommitSchema,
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
 * @param resolveUnifont - Finds a release's Unifont, for a meta that records none.
 * @returns The recorded Minecraft release and Hypixel pack, the recorded Unifont or, when
 * there is none, the recorded release's, and the NEU and SkyShards revisions.
 * @throws Error when the meta records no usable Minecraft and Hypixel pins, or no NEU or
 * SkyShards revision.
 */
export async function recordedPins(
  meta: unknown,
  resolveUnifont: (version: string) => Promise<UnifontRelease>,
): Promise<OfficialPins & { neuRevision: string; skyshardsRevision: string }> {
  if (!Value.Check(RecordedSchema, meta))
    throw new Error('The committed snapshot.meta.json records no usable pins.');
  return {
    release: meta.minecraft,
    hypixel: meta.hypixel,
    unifont: meta.unifont ?? (await resolveUnifont(meta.minecraft.version)),
    neuRevision: meta.neuRevision,
    skyshardsRevision: meta.skyshardsRevision,
  };
}
