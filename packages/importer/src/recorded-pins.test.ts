import { expect, it } from 'vitest';
import { FIXTURE_UNIFONT } from './minecraft/mojang-fixture.test-helper.ts';
import { recordedPins } from './recorded-pins.ts';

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
/** The source revisions the meta records. */
const revisions = {
  neuRevision: 'd'.repeat(40),
  skyshardsRevision: 'e'.repeat(40),
  greenhouseRevision: 'f'.repeat(40),
};
const offline = async (): Promise<never> => {
  throw new Error('Network access is forbidden.');
};

it('uses the pins and source revisions the committed meta records, without the network', async () => {
  await expect(
    recordedPins(
      { minecraft, hypixel, unifont: FIXTURE_UNIFONT, ...revisions },
      offline,
    ),
  ).resolves.toEqual({
    release: minecraft,
    hypixel,
    unifont: FIXTURE_UNIFONT,
    ...revisions,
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
        ...revisions,
      },
      offline,
    ),
  ).resolves.toMatchObject({ collections });
});

it('resolves Unifont from the recorded release when the meta has none', async () => {
  const versions: string[] = [];
  await expect(
    recordedPins({ minecraft, hypixel, ...revisions }, async (version) => {
      versions.push(version);
      return FIXTURE_UNIFONT;
    }),
  ).resolves.toEqual({
    release: minecraft,
    hypixel,
    unifont: FIXTURE_UNIFONT,
    ...revisions,
  });
  expect(versions).toEqual(['26.3']);
});

it('refuses a meta without usable pins', async () => {
  await expect(recordedPins({ minecraft }, offline)).rejects.toThrow(
    /snapshot\.meta\.json/,
  );
});

it('refuses a meta whose NEU, SkyShards or SkyShards-Greenhouse revision is missing or not a full commit ID', async () => {
  for (const meta of [
    ...Object.keys(revisions).map((key) => ({
      minecraft,
      hypixel,
      ...revisions,
      [key]: undefined,
    })),
    // A branch name would import whatever that branch holds now.
    { minecraft, hypixel, ...revisions, neuRevision: 'main' },
    { minecraft, hypixel, ...revisions, skyshardsRevision: 'ef6ee8f' },
    { minecraft, hypixel, ...revisions, greenhouseRevision: 'c6c8a7d' },
  ])
    await expect(recordedPins(meta, offline)).rejects.toThrow(
      /snapshot\.meta\.json/,
    );
});
