import { expect, it } from 'vitest';
import { readLuaTable } from './lua.ts';

it('reads strings, numbers, booleans and tables, whatever the spacing', () => {
  expect(
    readLuaTable(`--[[ ['Old'] = {}, -- a commented-out entry ]]
return {
\t['Jump'] = { -- its note
\t  max = 4, on=true, [1]='Rabbit\\'s Foot', ['9text'] = "a -- b",
    vars = {{-1, 2.5, nil, 'x'},},
\t}
}`),
  ).toEqual({
    Jump: {
      max: 4,
      on: true,
      1: "Rabbit's Foot",
      '9text': 'a -- b',
      vars: { 1: { 1: -1, 2: 2.5, 4: 'x' } },
    },
  });
});

it.each([
  ['no table', "return 'Speed'"],
  ['a second statement', "local x = 'Speed' return {}"],
  ['an expression', "return { a = 'Speed' .. 'I' }"],
  ['a call', 'return { a = f() }'],
  ['an unclosed table', 'return { a = 1'],
  ['a missing comma', 'return { a = 1 b = 2 }'],
  ['an unclosed comment', 'return {} --[[ a'],
  ['a key given twice', 'return { a = 1, a = 2 }'],
])('fails on %s', (_, module) => {
  expect(() => readLuaTable(module)).toThrow(/^The Lua /);
});
