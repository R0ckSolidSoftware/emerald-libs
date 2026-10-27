// The interactive mode's adapter to the terminal, and the only module that imports the
// TUI library (see ADR 0002): it turns keys into the reducer's actions and draws its state.
import type { ItemCatalog } from '@grind/core';
import {
  decodeKittyPrintable,
  getKeybindings,
  Key,
  matchesKey,
  ProcessTerminal,
  truncateToWidth,
  TuiAltScreen,
  type Terminal,
} from '@earendil-works/pi-tui';
import { initialState, reduce, type Action } from './state.ts';
import { drawFrame } from './view.ts';

/** What a key does: a reducer action, a page of scrolling, or nothing. */
type KeyResult = Action | { readonly type: 'page'; readonly by: 1 | -1 };

/** Lines the item screen keeps on screen when scrolling by a page. */
const PAGE_OVERLAP = 6;

const ESC = '\u001b';
const PASTE_START = `${ESC}[200~`;
const PASTE_END = `${ESC}[201~`;

const isPrintable = (char: string) => char >= ' ' && char !== '\u007f';

/**
 * The text a key types, if any. Besides plain characters, the terminal can send a
 * character as an escape sequence: the Kitty keyboard protocol's, or modifyOtherKeys'
 * `ESC [ 27 ; modifier ; code ~`, which pi-tui turns on when Kitty is missing. There a
 * shifted key, such as `;` on many layouts, still types its character.
 */
function typedText(data: string): string | undefined {
  const kitty = decodeKittyPrintable(data);
  if (kitty !== undefined) return kitty;
  if (data.startsWith(`${ESC}[27;`) && data.endsWith('~')) {
    const [modifier = 0, code = 0] = data.slice(5, -1).split(';').map(Number);
    // The modifier is 1 plus flags: Shift is 1, and Caps and Num Lock (64, 128) don't
    // change the character; any other flag makes it a shortcut, not text.
    const flags = (modifier - 1) & ~(1 | 64 | 128);
    return flags === 0 && code >= 32 ? String.fromCodePoint(code) : undefined;
  }
  return [...data].every(isPrintable) ? data : undefined;
}

function keyResult(data: string): KeyResult | undefined {
  if (data.startsWith(PASTE_START)) {
    // A paste arrives bracketed; it types its printable characters, newlines dropped.
    const text = [...data.slice(PASTE_START.length).replace(PASTE_END, '')]
      .filter(isPrintable)
      .join('');
    return text ? { type: 'type', text } : undefined;
  }
  if (matchesKey(data, Key.ctrl('c'))) return { type: 'quit' };
  if (matchesKey(data, Key.escape)) return { type: 'back' };
  if (matchesKey(data, Key.enter)) return { type: 'open' };
  if (matchesKey(data, Key.up)) return { type: 'move', by: -1 };
  if (matchesKey(data, Key.down)) return { type: 'move', by: 1 };
  if (matchesKey(data, Key.pageUp)) return { type: 'page', by: -1 };
  if (matchesKey(data, Key.pageDown)) return { type: 'page', by: 1 };
  if (matchesKey(data, Key.backspace)) return { type: 'erase' };
  const text = typedText(data);
  return text === undefined ? undefined : { type: 'type', text };
}

/**
 * The alternate screen's own viewport keys. Its renderer handles them before any
 * component sees a key, so they are released for the interactive mode to use: paging
 * scrolls the item screen's ways, and the viewport's search and prompt jumps don't apply.
 */
const RELEASED_KEYS = [
  'tui.altScreen.pageUp',
  'tui.altScreen.pageDown',
  'tui.altScreen.previousPrompt',
  'tui.altScreen.nextPrompt',
  'tui.altScreen.search',
];

/** Marks the selected line in reverse video, which shows whatever the colour settings. */
const reverse = (line: string) => `${ESC}[7m${line}${ESC}[27m`;

/**
 * Runs the interactive mode until the user quits, on the alternate screen, and always
 * hands the terminal back: on quitting, and on an error, which it then rethrows.
 *
 * @param catalog - The item catalog to browse.
 * @param terminal - The terminal to draw on; a test passes a fake one.
 * @returns When the user quits.
 */
export function runInteractive(
  catalog: ItemCatalog,
  terminal: Terminal = new ProcessTerminal(),
): Promise<void> {
  getKeybindings().setUserBindings(
    Object.fromEntries(RELEASED_KEYS.map((id) => [id, []])),
  );
  return new Promise((resolve, reject) => {
    const tui = new TuiAltScreen(terminal);
    let state = initialState;
    // The item screen's scroll position is layout, so it lives here, not in the state.
    let scroll = 0;
    let done = false;
    const finish = (error?: unknown) => {
      if (done) return;
      done = true;
      // Leave the alternate screen without printing the last frame into the shell.
      tui.stop({ preserveScreen: true });
      if (error === undefined) resolve();
      else reject(error);
    };

    tui.addChild({
      render(width) {
        try {
          const frame = drawFrame(catalog, state, terminal.rows, scroll);
          scroll = frame.scroll;
          return frame.lines.slice(0, terminal.rows).map((line, index) => {
            const fitted = truncateToWidth(line, width);
            return index === frame.selected ? reverse(fitted) : fitted;
          });
        } catch (error) {
          // The renderer is still writing this frame; stop once it has finished.
          queueMicrotask(() => finish(error));
          return [];
        }
      },
      handleInput(data) {
        try {
          const result = keyResult(data);
          if (result?.type === 'page') {
            scroll += result.by * Math.max(1, terminal.rows - PAGE_OVERLAP);
          } else if (result) {
            state = reduce(catalog, state, result);
            if (result.type === 'open' || result.type === 'back') scroll = 0;
          }
          if (state.quit) finish();
          else tui.requestRender();
        } catch (error) {
          finish(error);
        }
      },
      invalidate() {},
    });
    tui.setFocus(tui.children[0] ?? null);
    try {
      tui.start();
    } catch (error) {
      // Starting may have entered the alternate screen before it failed.
      finish(error);
    }
  });
}
