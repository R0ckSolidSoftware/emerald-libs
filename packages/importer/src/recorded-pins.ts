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
 * The official pins the committed meta records. Unifont is optional, since a meta written
 * before Unifont glyphs has none; the other fields are not read.
 */
const RecordedSchema = Type.Object({
  minecraft: MetaSchema.properties.minecraft,
  hypixel: HypixelReleaseSchema,
  unifont: Type.Optional(MetaSchema.properties.unifont),
});

/** The official sources an import reads, by their pins. */
export type OfficialPins = {
  release: MinecraftRelease;
  hypixel: HypixelRelease;
  unifont: UnifontRelease;
};

/**
 * Reads the official pins the committed meta records, so a change to the importer can be
 * re-run against the same official inputs.
 *
 * @param meta - The committed `snapshot.meta.json`, parsed.
 * @param resolveUnifont - Finds a release's Unifont, for a meta that records none.
 * @returns The recorded Minecraft release and Hypixel pack, and the recorded Unifont or,
 * when there is none, the recorded release's.
 * @throws Error when the meta records no usable Minecraft and Hypixel pins.
 */
export async function recordedPins(
  meta: unknown,
  resolveUnifont: (version: string) => Promise<UnifontRelease>,
): Promise<OfficialPins> {
  if (!Value.Check(RecordedSchema, meta))
    throw new Error('The committed snapshot.meta.json records no usable pins.');
  return {
    release: meta.minecraft,
    hypixel: meta.hypixel,
    unifont: meta.unifont ?? (await resolveUnifont(meta.minecraft.version)),
  };
}
