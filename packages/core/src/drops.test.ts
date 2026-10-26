import { expect, it } from 'vitest';
import { mobId } from './drops.ts';

it("names a mob's drop table by its item and tier", () => {
  expect(mobId('MAGE_OUTLAW_MINIBOSS', 12)).toBe('MAGE_OUTLAW_MINIBOSS__12');
});
