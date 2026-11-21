import { expect, it } from 'vitest';
import { FIXTURE_UNIFONT } from './minecraft/mojang-fixture.test-helper.ts';
import { recordedPins } from './recorded-pins.ts';
import type { CheckoutSourceId } from './data-sources.ts';

const minecraft = {
  version: '26.3',
  jarUrl: `https://piston-data.mojang.com/v1/objects/${'b'.repeat(40)}/client.jar`,
  jarSha1: 'b'.repeat(40),
};
const hypixel = {
  deployId: 'b3749f35-aa7e-4e8e-8ffa-edd5fba20a5b',
  packFormat: 97,
  url: 'https://resourcepacks.hypixel.net/SkyBlock/b3749f35-aa7e-4e8e-8ffa-edd5fba20a5b/97.zip',
  sha1: 'c'.repeat(40),
};
const collections = { version: '0.27.2.17', sha1: 'a'.repeat(40) };
/** The revision of each checkout source. */
const revisions: Record<CheckoutSourceId, string> = {
  neu: 'd'.repeat(40),
  skyshards: 'e'.repeat(40),
  'skyshards-greenhouse': 'f'.repeat(40),
};
/** The same revisions, in the meta's fields. */
const recordedRevisions = {
  neuRevision: revisions.neu,
  skyshardsRevision: revisions.skyshards,
  greenhouseRevision: revisions['skyshards-greenhouse'],
};
/** A meta that records every field the reader needs. */
const meta = {
  minecraft,
  hypixel,
  unifont: FIXTURE_UNIFONT,
  collections,
  ...recordedRevisions,
};
const unusable = /records no usable pins/;

it('uses the pins, collections resource and source revisions the committed meta records', () => {
  expect(recordedPins(meta)).toEqual({
    release: minecraft,
    hypixel,
    unifont: FIXTURE_UNIFONT,
    collections,
    revisions,
  });
});

it('refuses a meta without usable pins', () => {
  expect(() => recordedPins({ minecraft })).toThrow(unusable);
});

it('refuses a meta that records no Unifont or no collections resource', () => {
  for (const field of ['unifont', 'collections'])
    expect(() => recordedPins({ ...meta, [field]: undefined })).toThrow(
      unusable,
    );
});

it('refuses, for each checkout source, a meta whose revision is missing or not a full commit ID', () => {
  for (const field of Object.keys(recordedRevisions))
    // A short ID or a branch name would import whatever it names now.
    for (const revision of [undefined, 'ef6ee8f', 'main'])
      expect(() => recordedPins({ ...meta, [field]: revision })).toThrow(
        unusable,
      );
});
