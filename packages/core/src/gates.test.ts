import { expect, it } from 'vitest';
import { SOURCE_PLACES } from './sources.ts';
import {
  dropGatesOf,
  EVENTS,
  GATE_MAPS,
  listedGatesOf,
  mergeGates,
  perk,
  when,
} from './gates.ts';

it('holds exactly the events the gate maps and source table use', () => {
  const used = new Set(
    [
      ...GATE_MAPS.flatMap((map) => [...map.values()]),
      ...[...SOURCE_PLACES.values()].flatMap((place) =>
        place.kind === 'way' ? place.tags : [],
      ),
    ].flatMap((tag) => (tag.kind === 'when' ? [tag.event] : [])),
  );
  expect(new Set(Object.keys(EVENTS))).toEqual(used);
});

it('gives the settled events their periods and the rest only a clock', () => {
  expect(EVENTS).toEqual({
    "Jerry's Workshop": {
      clock: 'skyblock',
      period: {
        kind: 'skyblockWindow',
        start: { month: 'Late Winter', day: 1 },
        end: { month: 'Late Winter', day: 31 },
      },
    },
    Bingo: {
      clock: 'real',
      period: {
        kind: 'realMonthly',
        day: 1,
        time: '00:00',
        timeZone: 'America/New_York',
      },
    },
    'Year of the Pig': {
      clock: 'skyblock',
      period: { kind: 'skyblockYearCycle', every: 12, phase: 11 },
    },
    'Year of the Seal': {
      clock: 'skyblock',
      period: { kind: 'skyblockYearCycle', every: 12, phase: 6 },
    },
    'Year of the Witch': {
      clock: 'skyblock',
      period: { kind: 'skyblockYearCycle', every: 12, phase: 8 },
    },
    'Spooky Festival': {
      clock: 'skyblock',
      period: {
        kind: 'skyblockWindow',
        start: { month: 'Autumn', day: 29 },
        end: { month: 'Autumn', day: 31 },
      },
    },
    'New Year Celebration': {
      clock: 'skyblock',
      period: {
        kind: 'skyblockWindow',
        start: { month: 'Late Winter', day: 29 },
        end: { month: 'Late Winter', day: 31 },
      },
    },
    'The Great Spook': { clock: 'real' },
    'Raffle of the Century': { clock: 'skyblock' },
  });
});

it('merges gate lists into each gate once, by value, in first-seen order', () => {
  expect(
    mergeGates(
      [when('Bingo'), perk('Mining Fiesta')],
      [{ kind: 'mayorPerk', perk: 'Mining Fiesta' }, when("Jerry's Workshop")],
    ),
  ).toEqual([when('Bingo'), perk('Mining Fiesta'), when("Jerry's Workshop")]);
});

it('gates a drop or a listed source by the Mythological type of the mob it names', () => {
  const ritual = perk('Mythological Ritual');
  const drop = { mobRequirements: [] };
  expect(dropGatesOf(drop, ['Humanoid', 'Mythological'])).toEqual([ritual]);
  expect(dropGatesOf(drop, ['Humanoid'])).toEqual([]);
  expect(dropGatesOf(drop, undefined)).toEqual([]);
  const place = { ids: ['MOB', 'OTHER'], tags: [] };
  expect(
    listedGatesOf(place, (id) => (id === 'MOB' ? ['Mythological'] : [])),
  ).toEqual([ritual]);
  expect(listedGatesOf(place, () => undefined)).toEqual([]);
});
