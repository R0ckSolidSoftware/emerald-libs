import { describe, expect, it } from 'vitest';
import { styledName } from './level-style.ts';

describe('styledName', () => {
  it.each([
    ['Dragon Tracer V', 'Dragon Tracer 5'],
    ['Acacia Minion XII', 'Acacia Minion 12'],
    ['◆ Antlers Rune III', '◆ Antlers Rune 3'],
  ])('writes the level of %s in digits', (name, shown) => {
    expect(styledName(name, 'number')).toBe(shown);
    expect(styledName(name, 'roman')).toBe(name);
  });
});
