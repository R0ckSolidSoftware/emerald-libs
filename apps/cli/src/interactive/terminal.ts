// The interactive mode's adapter to the terminal, and the only module that imports the
// TUI library (see ADR 0002): it turns keys into the reducer's actions, implements the
// view's Paint, and draws the view's frames.
import type { ItemCatalog } from '@r0cksolid/emerald-core';
import {
  backgroundAnsi,
  compositeTuiLine,
  decodeKittyPrintable,
  getKeybindings,
  getTerminalColorMode,
  Key,
  matchesKey,
  parseColor,
  ProcessTerminal,
  styleText,
  truncateToWidth,
  TuiAltScreen,
  visibleWidth,
  wrapTextWithAnsi,
  type KeyId,
  type Terminal,
} from '@earendil-works/pi-tui';
import { initialState, reduce, type Action } from './state.ts';
import type { Paint } from './theme.ts';
import { drawFrame } from './view.ts';

/** What a key does: a reducer action, a page of moving, or nothing. */
type KeyResult = Action | { readonly type: 'page'; readonly by: 1 | -1 };

/** Lines a page of moving keeps on screen. */
const PAGE_OVERLAP = 12;

const ESC = '\u001b';
const RESET = `${ESC}[0m`;
/** One column wide, so a cut line keeps more of its text than `...` does. */
const ELLIPSIS = '…';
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
  const keys: readonly (readonly [KeyId, KeyResult])[] = [
    [Key.ctrl('c'), { type: 'quit' }],
    [Key.ctrl('k'), { type: 'search' }],
    [Key.escape, { type: 'back' }],
    [Key.enter, { type: 'open' }],
    [Key.up, { type: 'move', by: -1 }],
    [Key.down, { type: 'move', by: 1 }],
    [Key.left, { type: 'side', by: -1 }],
    [Key.right, { type: 'side', by: 1 }],
    [Key.home, { type: 'jump', to: 'first' }],
    [Key.end, { type: 'jump', to: 'last' }],
    [Key.pageUp, { type: 'page', by: -1 }],
    [Key.pageDown, { type: 'page', by: 1 }],
    [Key.backspace, { type: 'erase', what: 'character' }],
    [Key.ctrl('w'), { type: 'erase', what: 'word' }],
    [Key.ctrl('u'), { type: 'erase', what: 'all' }],
  ];
  const known = keys.find(([key]) => matchesKey(data, key));
  if (known) return known[1];
  const text = typedText(data);
  return text === undefined ? undefined : { type: 'type', text };
}

/**
 * The alternate screen's own viewport keys. Its renderer handles them before any
 * component sees a key, so they are released for the interactive mode to use.
 */
const RELEASED_KEYS = [
  'tui.altScreen.pageUp',
  'tui.altScreen.pageDown',
  'tui.altScreen.previousPrompt',
  'tui.altScreen.nextPrompt',
  'tui.altScreen.search',
];

/** The view's Paint, drawn with pi-tui in the colours the terminal supports. */
function terminalPaint(): Paint {
  const mode = getTerminalColorMode();
  return {
    style: (text, { fg, bg, bold, strikethrough }) =>
      styleText(
        text,
        {
          ...(fg && { fg: parseColor(fg) }),
          ...(bg && { bg: parseColor(bg) }),
          ...(bold && { bold }),
          ...(strikethrough && { strikethrough }),
        },
        mode,
      ),
    background: (colour) => backgroundAnsi(parseColor(colour), mode),
    line: (text, width, colour) => {
      const background = backgroundAnsi(parseColor(colour), mode);
      // Truncation and some styles end in a full reset, which would drop the background
      // for the rest of the line; reopening it after each reset keeps the line whole.
      const fitted = truncateToWidth(text, width, ELLIPSIS, true).replaceAll(
        RESET,
        RESET + background,
      );
      return `${background}${fitted}${ESC}[49m`;
    },
    width: visibleWidth,
    truncate: (text, width) => truncateToWidth(text, width, ELLIPSIS),
    wrap: (text, width) => wrapTextWithAnsi(text, width),
    overlay: compositeTuiLine,
  };
}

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
  const paint = terminalPaint();
  return new Promise((resolve, reject) => {
    const tui = new TuiAltScreen(terminal);
    let state = initialState(catalog);
    // The screen's scroll position is layout, so it lives here, not in the state, and
    // starts over whenever the screen changes.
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
          const frame = drawFrame(
            catalog,
            state,
            { width, height: terminal.rows },
            scroll,
            paint,
          );
          scroll = frame.scroll;
          // The overlay's scroll is the state's, kept within what the view could show.
          if (state.ways && state.ways.scroll !== frame.waysScroll)
            state = {
              ...state,
              ways: { ...state.ways, scroll: frame.waysScroll },
            };
          return frame.lines.map((line) => truncateToWidth(line, width));
        } catch (error) {
          // The renderer is still writing this frame; stop once it has finished.
          queueMicrotask(() => finish(error));
          return [];
        }
      },
      handleInput(data) {
        try {
          const result = keyResult(data);
          const page = Math.max(1, terminal.rows - PAGE_OVERLAP);
          if (result) {
            const before = state;
            state = reduce(
              catalog,
              state,
              result.type === 'page'
                ? { type: 'move', by: result.by * page }
                : result,
            );
            // Opening a screen or going back changes the history, or at least the kind.
            if (
              state.history !== before.history ||
              state.screen.kind !== before.screen.kind
            )
              scroll = 0;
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
