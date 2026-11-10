import type { Paint } from './theme.ts';

const width = (text: string) => [...text].length;
const cut = (text: string, columns: number) =>
  [...text].slice(0, Math.max(0, columns)).join('');

/** A Paint without colour, one column per character, so a line's width is its length. */
export const plain: Paint = {
  style: (text) => text,
  background: () => '',
  line: (text, columns) => {
    const fitted = cut(text, columns);
    return fitted + ' '.repeat(columns - width(fitted));
  },
  width,
  truncate: cut,
  wrap: (text, columns) => {
    const characters = [...text];
    const step = Math.max(1, columns);
    return Array.from(
      { length: Math.max(1, Math.ceil(characters.length / step)) },
      (_, index) => characters.slice(index * step, (index + 1) * step).join(''),
    );
  },
  overlay: (base, box, column, boxWidth) =>
    cut(base, column) + box + [...base].slice(column + boxWidth).join(''),
};
