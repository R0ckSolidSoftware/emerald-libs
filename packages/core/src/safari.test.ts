import { expect, it } from 'vitest';
import { safariOf } from './safari.ts';

it('reads each Critter Safari wording as its way, and no other line', () => {
  expect(
    [
      'Catch a Mantis Shrimp with a Critter Capsule in the Icy Biome of the Critter Safari.',
      'Play Hide and Seek with Hideyho in the Haunted Biome of the Critter Safari.',
      'Floor Drop in the Forest Biome of the Critter Safari.',
      'Floor Drop in Icy Biome of the Critter Safari.',
      'Critter Safari.',
      // A floor drop outside the Safari stays a Hunting line.
      'Floor Drop in Moonglade Marsh.',
    ].map(safariOf),
  ).toEqual([
    { kind: 'capsule', critter: 'Mantis Shrimp', biome: 'Icy' },
    { kind: 'hideAndSeek', critter: 'Hideyho', biome: 'Haunted' },
    { kind: 'floorDrop', biome: 'Forest' },
    { kind: 'floorDrop', biome: 'Icy' },
    { kind: 'unstated' },
    undefined,
  ]);
});
