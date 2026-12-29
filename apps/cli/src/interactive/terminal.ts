// The interactive mode's terminal adapter, and the only module that imports the
// TUI library (see ADR 0002): it turns keys into the reducer's actions, implements the
// view's Paint, draws the view's frames, handing what each reports back to the reducer, and
// keeps what the player opened in a QuestStore.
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
} from '@earendil-works/pi-tui';
import type { KeyId, Terminal } from '@earendil-works/pi-tui';
import type { QuestStore } from './quest-file.ts';
import { initialState, reduce } from './state.ts';
import type { Action, State } from './state.ts';
import type { Paint } from './theme.ts';
import { drawFrame } from './view.ts';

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

/** The action a key stands for, if any. */
function keyAction(data: string): Action | undefined {
  if (data.startsWith(PASTE_START)) {
    // A paste arrives bracketed; it types its printable characters, newlines dropped.
    const text = [...data.slice(PASTE_START.length).replace(PASTE_END, '')]
      .filter(isPrintable)
      .join('');
    return text ? { type: 'type', text } : undefined;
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
 * It reads the store before every key and saves after each one that changed what was
 * opened, so two windows each build on what the other saved. A store that can't be read is
 * never saved over, and what a failed save left out is saved by a later key. Either shows a
 * warning while it lasts, and stops nothing.
 *
 * @param catalog - The item catalog to browse.
 * @param store - Keeps what the player opened between runs.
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
    let failure:
      | { readonly on: 'read' | 'save'; readonly error: unknown }
      | undefined;
    /** What the store holds, if it can be read and holds anything. */
    const read = () => {
      try {
        const opened = store.read();
        failure = undefined;
        return opened;
      } catch (error) {
        failure = { on: 'read', error };
        return undefined;
      }
    };
    const warn = (current: State) =>
      reduce(catalog, current, {
        type: 'warned',
        warning:
          failure &&
          `not saved: quests can't be ${failure.on === 'read' ? 'read' : 'written'}`,
      });
    // Changed only by the reducer: by each key's action, by what each frame reports, and by
    // what the store holds.
    let state = initialState(catalog, read());
    /** What the store last held, by reference: anything else in the state is unsaved. */
    let stored = state.opened;
    state = warn(state);
    const load = () => {
      // After a failed save, the state is ahead of the store.
      const opened = failure?.on === 'save' ? undefined : read();
      if (opened) {
        state = reduce(catalog, state, { type: 'loaded', opened });
        stored = opened;
      }
    };
    const save = () => {
      if (failure?.on !== 'read' && state.opened !== stored) {
        try {
          store.save(state.opened);
          stored = state.opened;
          failure = undefined;
        } catch (error) {
          failure = { on: 'save', error };
        }
      }
      state = warn(state);
    };
    // The terminal's size when the last frame was drawn, so a key read after a resize but
    // before its redraw can tell the reducer that frame's page sizes no longer hold.
    let drawnAt = { columns: terminal.columns, rows: terminal.rows };
    let done = false;
    const finish = (error?: unknown) => {
      if (done) {
        return;
      }
      done = true;
      // Leave the alternate screen without printing the last frame into the shell.
      tui.stop({ preserveScreen: true });
      if (error === undefined) {
        resolve(failure && { unsaved: failure.error });
      } else {
        reject(error);
      }
    };

    tui.addChild({
      render(width) {
        try {
          drawnAt = { columns: terminal.columns, rows: terminal.rows };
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
          if (
            terminal.columns !== drawnAt.columns ||
            terminal.rows !== drawnAt.rows
          ) {
            state = reduce(catalog, state, { type: 'resized' });
          }
          const action = keyAction(data);
          if (action) {
            load();
            state = reduce(catalog, state, action);
            save();
          }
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
