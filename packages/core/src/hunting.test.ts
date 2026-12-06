import { describe, expect, it } from 'vitest';
import { huntOf, huntsInNotes } from './hunting.ts';

describe('huntOf', () => {
  it('reads each set wording as its method', () => {
    expect(huntOf('Catch with a Fishing Net.')).toEqual({
      kind: 'catch',
      tool: 'Fishing Net',
    });
    expect(huntOf('Place Hunting Traps in Galatea. (On Land).')).toEqual({
      kind: 'trap',
      place: 'Galatea',
      condition: 'On Land',
    });
    // NEU's wording, with a stray space before the full stop.
    expect(huntOf("Place Traps in Ant's Cave .")).toEqual({
      kind: 'trap',
      place: "Ant's Cave",
    });
    expect(huntOf('Charm Howling Spirit or Pack Spirit.')).toEqual({
      kind: 'charm',
      mobs: 'Howling Spirit or Pack Spirit',
    });
  });

  it('reads the older Salts wording as Charm', () => {
    expect(huntOf('Kill Cricket, Fly, or Mite while using Salts')).toEqual({
      kind: 'charm',
      mobs: 'Cricket, Fly, or Mite',
    });
  });

  it('leaves the Guaranteed Drop marker out of the mob', () => {
    expect(huntOf('Charm Lord Jawbus. (Guaranteed Drop)')).toEqual({
      kind: 'charm',
      mobs: 'Lord Jawbus',
    });
  });

  it('keeps any other line as written', () => {
    expect(huntOf('Found in Helix Tree Gifts.')).toEqual({
      kind: 'other',
      text: 'Found in Helix Tree Gifts.',
    });
  });
});

describe('huntsInNotes', () => {
  it('reads each note as its method, joining a note NEU wraps over lines', () => {
    expect(
      huntsInNotes([
        ' - Place Traps in Murkwater Depths.',
        '(Underwater).',
        ' - Kill Cricket, Fly, or',
        'Mite while using Salts.',
        // Notes without a full stop stay apart.
        ' - Catch with Lasso',
        ' - Charm Fly.',
      ]),
    ).toEqual([
      { kind: 'trap', place: 'Murkwater Depths', condition: 'Underwater' },
      { kind: 'charm', mobs: 'Cricket, Fly, or Mite' },
      { kind: 'catch', tool: 'Lasso' },
      { kind: 'charm', mobs: 'Fly' },
    ]);
  });
});
