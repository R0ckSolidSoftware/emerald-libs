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
const offline = async (): Promise<never> => {
  throw new Error('Network access is forbidden.');
};

it('uses the pins the committed meta records, without the network', async () => {
  await expect(
    recordedPins({ minecraft, hypixel, unifont: FIXTURE_UNIFONT }, offline),
  ).resolves.toEqual({ release: minecraft, hypixel, unifont: FIXTURE_UNIFONT });
});

it('resolves Unifont from the recorded release when the meta has none', async () => {
  const versions: string[] = [];
  await expect(
    recordedPins({ minecraft, hypixel }, async (version) => {
      versions.push(version);
      return FIXTURE_UNIFONT;
    }),
  ).resolves.toEqual({ release: minecraft, hypixel, unifont: FIXTURE_UNIFONT });
  expect(versions).toEqual(['26.3']);
});

it('refuses a meta without usable pins', async () => {
  await expect(recordedPins({ minecraft }, offline)).rejects.toThrow(
    /snapshot\.meta\.json/,
  );
});
