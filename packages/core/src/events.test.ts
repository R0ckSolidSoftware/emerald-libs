import { expect, it } from 'vitest';
import { SOURCE_PLACES } from './sources.ts';
import {
  EVENTS,
  MOB_KIND_TAGS,
  OFFER_TAGS,
  REQUIREMENT_TAGS,
  SELLER_TAGS,
} from './events.ts';

it('holds exactly the events the tag map and source table use', () => {
  const used = new Set(
    [
      ...REQUIREMENT_TAGS.values(),
      ...MOB_KIND_TAGS.values(),
      ...SELLER_TAGS.values(),
      ...[...OFFER_TAGS.values()].flatMap((offers) => [...offers.values()]),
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
    'Spooky Festival': { clock: 'skyblock' },
    'The Great Spook': { clock: 'real' },
    'New Year Celebration': { clock: 'skyblock' },
    'Year of the Seal': { clock: 'skyblock' },
    'Year of the Witch': { clock: 'skyblock' },
    'Raffle of the Century': { clock: 'skyblock' },
  });
});
