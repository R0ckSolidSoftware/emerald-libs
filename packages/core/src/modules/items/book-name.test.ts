import { expect, it } from 'vitest'
import { bookName } from './book-name.ts'

const loreOf = (line: string) => ['Combinable in Anvil', '', line, 'What the enchantment does.']

it("reads a book's name from its lore, with its level as a numeral even when the lore writes a number", () => {
  expect(bookName('AIMING;5', loreOf('Dragon Tracer V'))).toEqual({
    enchantment: 'AIMING',
    order: 5,
    line: 'Dragon Tracer V',
    name: 'Dragon Tracer',
  })
  expect(bookName('SCUBA;2', loreOf('Scuba 2'))).toMatchObject({ name: 'Scuba', line: 'Scuba II' })
})

it.each(['TEST;0', 'TEST;4000', 'TEST;1000000000000', `TEST;${'9'.repeat(310)}`])(
  'names no book whose level no numeral can write: %s',
  (id) => {
    expect(bookName(id, loreOf('Test I'))).toBeUndefined()
  },
)

it('names neither the generic book nor one whose lore breaks the layout', () => {
  expect(bookName('ENCHANTED_BOOK', loreOf('Smite III'))).toBeUndefined()
  expect(bookName('SMITE;1', ['Smite I'])).toBeUndefined()
})
