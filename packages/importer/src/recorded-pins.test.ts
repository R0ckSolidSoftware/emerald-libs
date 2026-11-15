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
const offline = async (): Promise<never> => {
  throw new Error('Network access is forbidden.');
};

it('uses the pins and source revisions the committed meta records, without the network', async () => {
  await expect(
    recordedPins(
      { minecraft, hypixel, unifont: FIXTURE_UNIFONT, ...recordedRevisions },
      offline,
    ),
  ).resolves.toEqual({
    release: minecraft,
    hypixel,
    unifont: FIXTURE_UNIFONT,
    revisions,
  });
});

it('returns the recorded collections resource, which a meta may lack', async () => {
  const collections = { version: '0.27.2.17', sha1: 'a'.repeat(40) };
  await expect(
    recordedPins(
      {
        minecraft,
        hypixel,
        unifont: FIXTURE_UNIFONT,
        collections,
        ...recordedRevisions,
      },
      offline,
    ),
  ).resolves.toMatchObject({ collections });
});

it('resolves Unifont from the recorded release when the meta has none', async () => {
  const versions: string[] = [];
  await expect(
    recordedPins(
      { minecraft, hypixel, ...recordedRevisions },
      async (version) => {
        versions.push(version);
        return FIXTURE_UNIFONT;
      },
    ),
  ).resolves.toEqual({
    release: minecraft,
    hypixel,
    unifont: FIXTURE_UNIFONT,
    revisions,
  });
  expect(versions).toEqual(['26.3']);
});

it('refuses a meta without usable pins', async () => {
  await expect(recordedPins({ minecraft }, offline)).rejects.toThrow(
    /snapshot\.meta\.json/,
  );
});

it('refuses, for each checkout source, a meta whose revision is missing or not a full commit ID', async () => {
  for (const field of Object.keys(recordedRevisions))
    // A short ID or a branch name would import whatever it names now.
    for (const revision of [undefined, 'ef6ee8f', 'main'])
      await expect(
        recordedPins(
          { minecraft, hypixel, ...recordedRevisions, [field]: revision },
          offline,
        ),
      ).rejects.toThrow(/snapshot\.meta\.json/);
});
