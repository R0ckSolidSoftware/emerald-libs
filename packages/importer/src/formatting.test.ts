import { expect, it } from 'vitest';
import { stripColors } from './formatting.ts';

it('strips formatting codes and control characters, which a terminal would act on', () => {
  expect(stripColors('§cKill §lZealot\u001b[2J\u0007.')).toBe(
    'Kill Zealot[2J.',
  );
});
