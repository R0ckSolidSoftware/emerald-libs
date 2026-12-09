import {
  committedDataDirectory,
  loadItemCatalog,
} from '@r0cksolid/emerald-core/loader';
import { slayerGoal } from '@r0cksolid/emerald-core';
import { describe, expect, it } from 'vitest';
import { formatSlayer } from './format-slayer.ts';

const catalog = await loadItemCatalog(committedDataDirectory(), null);
const vampire = catalog.slayers.find(({ id }) => id === 'vampire');
if (!vampire) {
  throw new Error('The committed snapshot has no vampire slayer.');
}

describe('formatSlayer', () => {
  it('names a cost in Motes, and lines up a single boss with the counts above it', () => {
    const goal = slayerGoal(catalog, 'vampire', { xp: 100, level: 3 });

    expect(formatSlayer(vampire, goal, catalog)).toBe(
      [
        'Riftstalker Bloodfiend  vampire',
        '140 XP to Vampire Slayer 3, from 100 XP (Vampire Slayer 2)',
        '',
        '  Tier 1   10 XP  14 bosses  28,000 × Mote',
        '  Tier 2   25 XP   6 bosses  24,000 × Mote',
        '  Tier 3   60 XP   3 bosses  15,000 × Mote',
        '  Tier 4  120 XP   2 bosses  14,000 × Mote',
        '  Tier 5  150 XP   1 boss    10,000 × Mote',
      ].join('\n'),
    );
  });

  it('says when the XP already reaches the level', () => {
    const goal = slayerGoal(catalog, 'vampire', { xp: 300, level: 3 });

    expect(formatSlayer(vampire, goal, catalog)).toBe(
      'Riftstalker Bloodfiend  vampire\n300 XP (Vampire Slayer 3) already reaches Vampire Slayer 3.',
    );
  });
});
