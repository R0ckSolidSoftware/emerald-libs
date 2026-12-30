import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import {
  FIXTURE_SOURCES,
  FIXTURE_UNIFONT,
} from './manifest-fixture.test-helper.ts';
import { recordedPins } from './recorded-pins.ts';
import { byCheckout } from './data-sources.ts';

const { minecraft, hypixel } = FIXTURE_SOURCES;
const collections = { version: '0.27.2.17', sha1: 'a'.repeat(40) };
const itemsResource = { lastUpdated: 1_796_233_080_325, sha1: 'b'.repeat(40) };
const wiki = {
  pages: { Sharpness: 899_437 },
  mobs: {
    newestRevision: 906_996,
    fetchedAt: '2026-01-02T00:00:00.000Z',
    variantsSha1: 'c'.repeat(40),
    statsSha1: 'd'.repeat(40),
  },
};
/** A distinct full commit ID for each checkout source. */
const revisions = byCheckout(['id'], ({ id }) =>
  createHash('sha1').update(id).digest('hex'),
);
/** The same revisions, in the meta fields the registry names. */
const recordedRevisions = byCheckout(['revision'], ({ id }) => revisions[id]);
/** A meta that records every field the reader needs. */
const meta = {
  minecraft,
  hypixel,
  unifont: FIXTURE_UNIFONT,
  collections,
  itemsResource,
  wiki,
  skipped: [],
  ...recordedRevisions,
};
const unusable = /records no usable pins/;

it('uses the pins, Hypixel resources and source revisions the committed meta records', () => {
  expect(recordedPins(meta)).toEqual({
    release: minecraft,
    hypixel,
    unifont: FIXTURE_UNIFONT,
    collections,
    itemsResource,
    wiki,
    skipped: [],
    revisions,
  });
});

it('accepts a meta from before the import read the wiki tables of mobs', () => {
  const { pages } = wiki;
  expect(recordedPins({ ...meta, wiki: { pages } }).wiki).toEqual({ pages });
});

it('refuses a meta without usable pins', () => {
  expect(() => recordedPins({ minecraft })).toThrow(unusable);
});

it('refuses a meta that records no Unifont, collections resource, items resource or wiki pages', () => {
  for (const field of ['unifont', 'collections', 'itemsResource', 'wiki']) {
    expect(() => recordedPins({ ...meta, [field]: undefined })).toThrow(
      unusable,
    );
  }
});

it('refuses, for each checkout source, a meta whose revision is missing or not a full commit ID', () => {
  for (const field of Object.keys(recordedRevisions)) {
    // A short ID or a branch name would import whatever it names now.
    for (const revision of [undefined, 'ef6ee8f', 'main']) {
      expect(() => recordedPins({ ...meta, [field]: revision })).toThrow(
        unusable,
      );
    }
  }
});
