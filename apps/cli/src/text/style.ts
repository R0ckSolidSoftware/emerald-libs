// How emerald's text output is coloured, in one place so every command looks alike.
// Node's styleText leaves text plain when stdout is not a terminal, NO_COLOR is set, or
// the terminal has no colour, so piped output and scripts see the words alone.
import { styleText } from 'node:util'

export const style = {
  /** An item's title line. */
  title: (text: string) => styleText('bold', text),
  /** A section heading, such as `Make › Kat`. */
  heading: (text: string) => styleText(['bold', 'cyan'], text),
  /** A way's tag, such as `[upgrade]`. */
  tag: (text: string) => styleText('yellow', text),
  /** Secondary text, such as a drop's notes or a recipe's unlock requirement. */
  dim: (text: string) => styleText('dim', text),
}
