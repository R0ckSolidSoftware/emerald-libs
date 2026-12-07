// How an attribute shard is got in the Critter Safari, read from its Attribute Menu line.
// The item catalog doc says why the Safari is its own method rather than Hunting.
import { Type } from 'typebox';
import type { Static } from 'typebox';

/** One way to get a shard in the Critter Safari, and the biome it happens in. */
export const SafariSchema = Type.Union([
  // "Catch a Flitter with a Critter Capsule in the Cavern Biome of the Critter Safari."
  Type.Object(
    {
      kind: Type.Literal('capsule'),
      critter: Type.String(),
      biome: Type.String(),
    },
    { additionalProperties: false },
  ),
  // "Play Hide and Seek with Hideyho in the Haunted Biome of the Critter Safari."
  Type.Object(
    {
      kind: Type.Literal('hideAndSeek'),
      critter: Type.String(),
      biome: Type.String(),
    },
    { additionalProperties: false },
  ),
  // "Floor Drop in the Forest Biome of the Critter Safari."
  Type.Object(
    { kind: Type.Literal('floorDrop'), biome: Type.String() },
    { additionalProperties: false },
  ),
  // "Critter Safari.", which names neither critter nor biome.
  Type.Object(
    { kind: Type.Literal('unstated') },
    { additionalProperties: false },
  ),
]);
export type Safari = Static<typeof SafariSchema>;

/**
 * Reads an Attribute Menu line that names the Critter Safari, such as `Floor Drop in Icy
 * Biome of the Critter Safari.`
 *
 * @param line - One line of a shard's `huntingLines`.
 * @returns The Safari way it names, or `undefined` for a line in none of the set wordings,
 * which stays a Hunting line.
 */
export function safariOf(line: string): Safari | undefined {
  const text = line.trim();
  if (text === 'Critter Safari.') {
    return { kind: 'unstated' };
  }
  const capsule =
    /^Catch an? (.+) with a Critter Capsule in the (\w+) Biome of the Critter Safari\.$/.exec(
      text,
    );
  if (capsule?.[1] && capsule[2]) {
    return { kind: 'capsule', critter: capsule[1], biome: capsule[2] };
  }
  const hideAndSeek =
    /^Play Hide and Seek with (.+) in the (\w+) Biome of the Critter Safari\.$/.exec(
      text,
    );
  if (hideAndSeek?.[1] && hideAndSeek[2]) {
    return {
      kind: 'hideAndSeek',
      critter: hideAndSeek[1],
      biome: hideAndSeek[2],
    };
  }
  const biome =
    /^Floor Drop in (?:the )?(\w+) Biome of the Critter Safari\.$/.exec(
      text,
    )?.[1];
  return biome ? { kind: 'floorDrop', biome } : undefined;
}
