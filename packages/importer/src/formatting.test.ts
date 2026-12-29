import { expect, it } from 'vitest';
import { stripColors, stripDecoration } from './formatting.ts';

it('strips formatting codes and control characters, which a terminal would act on', () => {
  expect(stripColors('§cKill §lZealot\u001b[2J\u0007.')).toBe(
    'Kill Zealot[2J.',
  );
});

it('drops obfuscated decoration with the spaces beside it, and keeps other obfuscated text', () => {
  expect(stripDecoration('§c§l§ka§r §c§lSPECIAL §c§l§ka')).toBe('SPECIAL');
  expect(stripDecoration('§5§kX§5 Rift-Transferable §5§kX')).toBe(
    'Rift-Transferable',
  );
  expect(stripDecoration(' §7You have §a§k73')).toBe(' You have 73');
});
