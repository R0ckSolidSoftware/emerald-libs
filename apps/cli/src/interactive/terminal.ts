// The interactive mode's terminal adapter, and the only module that imports the
// TUI library (see ADR 0002): it turns keys into the reducer's actions, implements the
// view's Paint, draws the view's frames, handing what each reports back to the reducer, and
// hands what the player opened or entered to the keeper that saves it.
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
  TUI_KEYBINDINGS,
  TuiAltScreen,
  visibleWidth,
  wrapTextWithAnsi,
} from '@earendil-works/pi-tui';
import type { KeyId, Terminal } from '@earendil-works/pi-tui';
import { NOTHING_SAVED } from './opened.ts';
import type { QuestStore } from './quest-file.ts';
import { questKeeper } from './quest-keeper.ts';
import type { Kept } from './quest-keeper.ts';
import { initialState, reduce } from './state.ts';
import type { Action, State } from './state.ts';
import type { Paint } from './theme.ts';
import { drawFrame, isTooSmall } from './view.ts';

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
  if (kitty !== undefined) {
    return kitty;
  }
  if (data.startsWith(`${ESC}[27;`) && data.endsWith('~')) {
    const [modifier = 0, code = 0] = data.slice(5, -1).split(';').map(Number);
    // The modifier is 1 plus flags: Shift is 1, and Caps and Num Lock (64, 128) don't
    // change the character; any other flag makes it a shortcut, not text.
    const flags = (modifier - 1) & ~(1 | 64 | 128);
    return flags === 0 && code >= 32 ? String.fromCodePoint(code) : undefined;
  }
  return [...data].every(isPrintable) ? data : undefined;
}

/** The action a key stands for. */
function keyAction(data: string): Action {
  if (data.startsWith(PASTE_START)) {
    // A paste arrives bracketed; it types its printable characters, newlines dropped.
    const text = [...data.slice(PASTE_START.length).replace(PASTE_END, '')]
      .filter(isPrintable)
      .join('');
    return text ? { type: 'type', text } : { type: 'unbound' };
  }
  const keys: readonly (readonly [KeyId, Action])[] = [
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
  if (known) {
    return known[1];
  }
  const text = typedText(data);
  return text === undefined ? { type: 'unbound' } : { type: 'type', text };
}

/**
 * The alternate screen's own viewport keys. Its renderer handles them before any
 * component sees a key, so all are released: the interactive mode uses some, and any other
 * must still reach it to cancel a pending question.
 */
const RELEASED_KEYS = Object.keys(TUI_KEYBINDINGS).filter((id) =>
  id.startsWith('tui.altScreen.'),
);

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
 * What the player opens or enters is kept after every key, as {@link questKeeper} describes. While it
 * can't be, the screen says so, and nothing stops.
 *
 * @param catalog - The item catalog to browse.
 * @param store - Keeps what the player opened and entered between runs.
 * @param terminal - The terminal to draw on; a test passes a fake one.
 * @returns When the user quits: what kept the last changes from being saved, if anything.
 */
export function runInteractive(
  catalog: ItemCatalog,
  store: QuestStore,
  terminal: Terminal = new ProcessTerminal(),
): Promise<{ readonly unsaved: unknown } | undefined> {
  getKeybindings().setUserBindings(
    Object.fromEntries(RELEASED_KEYS.map((id) => [id, []])),
  );
  const paint = terminalPaint();
  return new Promise((resolve, reject) => {
    const tui = new TuiAltScreen(terminal);
    const keep = questKeeper(store);
    // The state is changed only by the reducer: by each key's action, by what each frame
    // reports, and by what the keeper answers.
    const settle = (next: State, { opened, xp, failure }: Kept) =>
      reduce(catalog, next, {
        type: 'kept',
        opened,
        xp,
        warning: failure?.warning,
      });
    let kept = keep(NOTHING_SAVED, NOTHING_SAVED);
    let state = settle(initialState(catalog, kept.opened), kept);
    // The size the reducer last heard of, none yet. Every resize, key and frame tells it a new
    // one first, so nothing is judged by a size the window no longer has.
    let known = { columns: 0, rows: 0 };
    const tellSize = () => {
      const { columns, rows } = terminal;
      if (columns !== known.columns || rows !== known.rows) {
        known = { columns, rows };
        state = reduce(catalog, state, {
          type: 'resized',
          tooSmall: isTooSmall({ width: columns, height: rows }),
        });
      }
    };
    // The library asks for a redraw on every resize but draws several as one, so a size the
    // window had only in between is seen here and nowhere else.
    const requestRender = tui.requestRender.bind(tui);
    tui.requestRender = (force) => {
      tellSize();
      requestRender(force);
    };
    let done = false;
    const finish = (error?: unknown) => {
      if (done) {
        return;
      }
      done = true;
      // Leave the alternate screen without printing the last frame into the shell.
      tui.stop({ preserveScreen: true });
      if (error === undefined) {
        resolve(kept.failure && { unsaved: kept.failure.error });
      } else {
        reject(error);
      }
    };

    tui.addChild({
      render(width) {
        try {
          tellSize();
          const frame = drawFrame(
            catalog,
            state,
            { width, height: terminal.rows },
            paint,
          );
          // Drawing the state again with what the frame reports draws the same frame, so
          // this needs no render of its own.
          state = reduce(catalog, state, { type: 'viewed', frame });
          return frame.lines.map((line) => truncateToWidth(line, width));
        } catch (error) {
          // The renderer is still writing this frame; stop once it has finished.
          queueMicrotask(() => finish(error));
          return [];
        }
      },
      handleInput(data) {
        try {
          tellSize();
          const next = reduce(catalog, state, keyAction(data));
          kept = keep(state, next);
          state = settle(next, kept);
          if (state.quit) {
            finish();
          } else {
            tui.requestRender();
          }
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
