import {
  committedDataDirectory,
  loadItemCatalog,
} from '@r0cksolid/emerald-core/loader';
import { expect, it } from 'vitest';
import { namerOf } from './namer.ts';

it('tells apart an item whose shown name another item shares, a pet by its rarity', async () => {
  const catalog = await loadItemCatalog(committedDataDirectory(), null);
  const { named } = namerOf(catalog, {
    name: (text) => text,
    aside: (text) => text,
  });

  expect(named('BAT;4')).toBe('Bat · Legendary');
  expect(named('ADAPTIVE_BELT')).toBe('Adaptive Belt  ADAPTIVE_BELT');
  expect(named('STARRED_ADAPTIVE_BELT')).toBe(
    'Adaptive Belt  STARRED_ADAPTIVE_BELT',
  );
  expect(named('HYPERION')).toBe('Hyperion');
});

it('titles an item with its id, once when the two are the same', async () => {
  const catalog = await loadItemCatalog(committedDataDirectory(), null);
  const { titled } = namerOf(catalog, {
    name: (text) => text,
    aside: (text) => text,
  });

  expect(titled('HYPERION')).toBe('Hyperion  HYPERION');
  expect(titled('TNT')).toBe('TNT');
});
