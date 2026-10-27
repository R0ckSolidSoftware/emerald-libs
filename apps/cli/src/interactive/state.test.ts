import { fileURLToPath } from 'node:url';
import { itemWays } from '@grind/core';
import { loadItemCatalog } from '@grind/core/loader';
import { describe, expect, it } from 'vitest';
import { initialState, reduce, type Action, type State } from './state.ts';

const fixture = fileURLToPath(
  new URL('../../../../packages/core/testing/snapshot/', import.meta.url),
);
const catalog = await loadItemCatalog(fixture, null);

/** The state after a run of actions from the start. */
const after = (...actions: Action[]) =>
  actions.reduce<State>(
    (state, action) => reduce(catalog, state, action),
    initialState,
  );
const typing = (text: string): Action[] =>
  [...text].map((character) => ({ type: 'type', text: character }));

describe('the search screen', () => {
  it("narrows its rows as the query grows, as the core's search ranks them", () => {
    const state = after(...typing('diamond'));

    expect(state.screen).toMatchObject({
      kind: 'search',
      query: 'diamond',
      rows: catalog.search('diamond', 50, 0).rows,
      selected: 0,
    });
    const widened = reduce(catalog, after(...typing('diamonds')), {
      type: 'erase',
    });
    expect(widened.screen).toEqual(state.screen);
  });

  it("makes each of a family's members its own entry", () => {
    const state = after(...typing('tiger'));

    expect(state.screen.kind === 'search' && state.screen.entries).toEqual(
      [0, 1, 2, 3, 4].map((tier) => `TIGER;${tier}`),
    );
    const opened = reduce(
      catalog,
      reduce(catalog, state, { type: 'move', by: 4 }),
      {
        type: 'open',
      },
    );
    expect(opened.screen).toMatchObject({ kind: 'item', id: 'TIGER;4' });
    // Back restores the search as it was left, selection included.
    expect(reduce(catalog, opened, { type: 'back' }).screen).toMatchObject({
      kind: 'search',
      query: 'tiger',
      selected: 4,
    });
  });

  it('types q into the query rather than quitting', () => {
    const state = after(...typing('quartz'));

    expect(state.screen).toMatchObject({ kind: 'search', query: 'quartz' });
    expect(state.quit).toBe(false);
  });
});

describe('the item screen', () => {
  it('shows the opened item with its ways, and walks to an input and back', () => {
    const search = after(...typing('refined diamond'));
    const item = reduce(catalog, search, { type: 'open' });

    expect(item.screen).toEqual({
      kind: 'item',
      id: 'REFINED_DIAMOND',
      ways: itemWays(catalog, 'REFINED_DIAMOND'),
      // Two craft slots and a forge all take it; it is one input.
      inputs: ['ENCHANTED_DIAMOND_BLOCK'],
      selected: 0,
    });

    const input = reduce(catalog, item, { type: 'open' });
    expect(input.screen).toMatchObject({
      kind: 'item',
      id: 'ENCHANTED_DIAMOND_BLOCK',
    });
    const back = reduce(catalog, input, { type: 'back' });
    expect(back).toEqual(item);
    expect(reduce(catalog, back, { type: 'back' })).toEqual(search);
  });

  it("lists a shard's fusion inputs once each, in the order its ways name them", () => {
    const state = after(...typing('ATTRIBUTE_SHARD_DEADEYE;1'), {
      type: 'open',
    });

    expect(state.screen).toMatchObject({
      kind: 'item',
      inputs: [
        'ATTRIBUTE_SHARD_CATACOMBS_CAP;1',
        'ATTRIBUTE_SHARD_UNDEAD_ESSENCE;1',
        'ATTRIBUTE_SHARD_REPTILOID;1',
      ],
    });
  });

  it("takes an offer's item costs as inputs, leaving out ids without an item", () => {
    const state = after(...typing('DIAMONITE'), { type: 'open' });

    // Its craft takes Refined Diamond, its forge Emerald, and its NPC offer a Lost Gem
    // the snapshot has no item for.
    expect(state.screen).toMatchObject({
      kind: 'item',
      inputs: ['REFINED_DIAMOND', 'EMERALD'],
    });
  });

  it('quits on q', () => {
    const state = after(...typing('tiger'), { type: 'open' }, ...typing('q'));

    expect(state.quit).toBe(true);
  });
});

describe('actions that have nothing to act on', () => {
  it('leave the state unchanged', () => {
    const tiger = after(...typing('tiger'));
    const noMatches = after(...typing('zzqqxx'));

    expect(reduce(catalog, tiger, { type: 'move', by: -1 })).toBe(tiger);
    const last = reduce(catalog, tiger, { type: 'move', by: 4 });
    expect(reduce(catalog, last, { type: 'move', by: 1 })).toBe(last);
    expect(reduce(catalog, noMatches, { type: 'open' })).toBe(noMatches);
    expect(reduce(catalog, initialState, { type: 'back' })).toBe(initialState);
    expect(reduce(catalog, initialState, { type: 'erase' })).toBe(initialState);
  });

  it('quit from anywhere', () => {
    expect(reduce(catalog, initialState, { type: 'quit' }).quit).toBe(true);
  });
});
