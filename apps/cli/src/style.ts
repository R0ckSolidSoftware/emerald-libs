// How emerald's text output is coloured, in one place so every command looks alike.
// Node's styleText leaves text plain when stdout is not a terminal, NO_COLOR is set, or
// the terminal has no colour, so piped output and scripts see the words alone.
import { styleText } from 'node:util';

/** An item's title line. */
export const title = (text: string) => styleText('bold', text);
/** A section heading, such as `Make › Kat`. */
export const heading = (text: string) => styleText(['bold', 'cyan'], text);
/** A way's tag, such as `[upgrade]`. */
export const tag = (text: string) => styleText('yellow', text);
/** Secondary text, such as a drop's notes or a recipe's unlock requirement. */
export const dim = (text: string) => styleText('dim', text);
