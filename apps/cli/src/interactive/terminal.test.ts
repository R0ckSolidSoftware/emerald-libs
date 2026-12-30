import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import type { Terminal } from '@earendil-works/pi-tui';
import { loadItemCatalog } from '@r0cksolid/emerald-core/loader';
import { expect, it } from 'vitest';
import type { Saved } from './opened.ts';
import type { QuestStore } from './quest-file.ts';
import { runInteractive } from './terminal.ts';

const fixture = fileURLToPath(
  new URL('../../../../packages/core/testing/snapshot/', import.meta.url),
);
const catalog = await loadItemCatalog(fixture, null);

/** A terminal of `rows` lines that records what is drawn and lets the test press keys. */
function fakeTerminal(rows = 20) {
  let press: (data: string) => void = () => {};
  let redraw = () => {};
  let written = '';
  let everything = '';
  const terminal: Terminal = {
    start: (onInput, onResize) => {
      press = onInput;
      redraw = onResize;
    },
    stop: () => {},
    drainInput: async () => {},
    write: (data) => {
      written += data;
      everything += data;
    },
    columns: 100,
    get rows() {
      return rows;
    },
    kittyProtocolActive: false,
    moveBy: () => {},
    hideCursor: () => {},
    showCursor: () => {},
    clearLine: () => {},
    clearFromCursor: () => {},
    clearScreen: () => {},
    setTitle: () => {},
    setProgress: () => {},
    setProgramStatus: () => {},
  };
  // Drawing is scheduled, so a press settles before the screen is read.
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
  return {
    terminal,
    press: async (...keys: string[]) => {
      for (const key of keys) {
        press(key);
      }
      await settle();
    },
    /** Presses a key without waiting for the frame it leads to. */
    pressNow: (key: string) => press(key),
    /** Changes the terminal's height, as a resize does, without drawing. */
    resize: (height: number) => {
      rows = height;
    },
    /** Changes the terminal's height and says so, as a real resize does, before a redraw. */
    resizeAndTell: (height: number) => {
      rows = height;
      redraw();
    },
    /** Draws at the terminal's height, as a resize does next. */
    redraw: async () => {
      redraw();
      await settle();
    },
    /** Every byte written, escape sequences included. */
    raw: () => everything,
    /** The text drawn since the last read, without escape sequences. */
    drawn: () => {
      const text = stripVTControlCharacters(written);
      written = '';
      return text;
    },
  };
}

/** A store in memory. */
function memoryStore(): QuestStore {
  let held: Saved | undefined;
  return {
    read: () => held,
    save: (saved) => {
      held = saved;
    },
  };
}

it('draws the palette and its rows, and passes keys to the state machine', async () => {
  const fake = fakeTerminal();
  const running = runInteractive(catalog, memoryStore(), fake.terminal);

  await fake.press(...'tiger');
  const search = fake.drawn();
  expect(search).toContain('⌕  tiger');
  expect(search).toContain('Tiger');

  // → picks the family's next variant, and Enter starts its quest.
  await fake.press('\u001b[C', '\r');
  const quest = fake.drawn();
  expect(quest).toContain('Quest accepted: Tiger');
  // The chicken Oringo takes is gathered, not bought.
  expect(quest).toMatch(/128× Raw Chicken +gather · Farming \+1/);

  await fake.press('\u0003');
  await expect(running).resolves.toBeUndefined();
});

it('types pasted text and shifted keys sent as escape sequences', async () => {
  const fake = fakeTerminal();
  const running = runInteractive(catalog, memoryStore(), fake.terminal);

  // A bracketed paste, then Shift+E as modifyOtherKeys sends it.
  await fake.press('\u001b[200~tig\u001b[201~', '\u001b[27;2;69~');
  expect(fake.drawn()).toContain('⌕  tigE');

  await fake.press('\u0003');
  await running;
});

it("scrolls a checklist row's ways by a page, and closes them on Esc", async () => {
  const fake = fakeTerminal(15);
  const running = runInteractive(catalog, memoryStore(), fake.terminal);

  // G selects the quest's own step, its last row.
  await fake.press(...'refined diamond', '\r', 'G', '\r');
  const overlay = fake.drawn();
  expect(overlay).toContain('Ways to get it');
  expect(overlay).not.toContain('Make › Forging');
  await fake.press(...Array(2).fill('\u001b[6~'));
  expect(fake.drawn()).toContain('Make › Forging');

  await fake.press('\u001b');
  expect(fake.drawn()).not.toContain('Ways to get it');
  await fake.press('q');
  await running;
});

it('pages one entry when a key arrives after a resize but before its redraw', async () => {
  // Both palettes are drawn at 40 lines, then shrunk; only the key after the resize differs.
  const opened = async (key: string) => {
    const fake = fakeTerminal(40);
    const running = runInteractive(catalog, memoryStore(), fake.terminal);
    await fake.press(...'a');
    fake.resize(15);
    await fake.press(key, '\r');
    const text = fake.drawn();
    await fake.press('\u0003');
    await running;
    return text;
  };
  expect(await opened('\u001b[6~')).toBe(await opened('\u001b[B'));
});

it('hands the terminal back with its cursor shown when drawing fails', async () => {
  const failing = {
    ...catalog,
    summaryOf: (id: string) => {
      if (id === 'TIGER;4') {
        throw new Error('broken record');
      }
      return catalog.summaryOf(id);
    },
  };
  const fake = fakeTerminal();
  // Expected before any key, so the failure is never an unhandled rejection.
  const failed = expect(
    runInteractive(failing, memoryStore(), fake.terminal),
  ).rejects.toThrow('broken record');

  // → picks Tiger's last variant, which the palette then draws.
  await fake.press(...'tiger', ...Array(4).fill('\u001b[C'));
  await failed;
  const afterExit = fake.raw().split('\u001b[?1049l').at(-1) ?? '';
  expect(afterExit).toContain('\u001b[?25h');
  expect(afterExit).not.toContain('\u001b[?25l');
});

it('hands the terminal back when starting fails', async () => {
  const fake = fakeTerminal();
  let stopped = false;
  const terminal: Terminal = {
    ...fake.terminal,
    start: () => {
      throw new Error('no raw mode');
    },
    stop: () => {
      stopped = true;
    },
  };

  await expect(
    runInteractive(catalog, memoryStore(), terminal),
  ).rejects.toThrow('no raw mode');
  expect(stopped).toBe(true);
  expect(fake.raw()).toContain('\u001b[?1049l');
});

it('resumes a quest in the next run, even one that ended without quitting', async () => {
  const store = memoryStore();
  const first = fakeTerminal();
  // Never quit, as when its window is closed.
  void runInteractive(catalog, store, first.terminal);
  await first.press(...'refined diamond', '\r', 'x');

  const second = fakeTerminal();
  const running = runInteractive(catalog, store, second.terminal);
  await second.press('\r');
  expect(second.drawn()).toMatch(/Quest resumed: Refined Diamond ×1 · 1\/2/);
  await second.press('q');
  await expect(running).resolves.toBeUndefined();
});

it('keeps a count typed on a row for the next run', async () => {
  const store = memoryStore();
  const first = fakeTerminal();
  const running = runInteractive(catalog, store, first.terminal);
  // Refined Diamond takes two Enchanted Diamond Blocks; Backspace takes the 9 back.
  await first.press(...'refined diamond', '\r', '1', '9', '\u007f', '\r', 'q');
  await running;

  const second = fakeTerminal();
  const resumed = runInteractive(catalog, store, second.terminal);
  await second.press('\r');
  const quest = second.drawn();
  expect(quest).toContain('Quest resumed: Refined Diamond ×1 · 0/2');
  expect(quest).toMatch(/◐ 1× Enchanted Diamond Block of 2/);
  await second.press('q');
  await resumed;
});

it.each([
  ['Tab', '\t'],
  ['Ctrl+Home, which the terminal library has a use for', '\u001b[1;5H'],
  ['Ctrl+End, which it has too', '\u001b[1;5F'],
])('keeps the ticks when r is followed by %s, then Enter', async (_, key) => {
  const store = memoryStore();
  const fake = fakeTerminal();
  const running = runInteractive(catalog, store, fake.terminal);
  await fake.press(...'refined diamond', '\r', 'x', 'r');
  expect(fake.drawn()).toContain('Start over?');
  // Enter opens the row's ways again.
  await fake.press(key, '\r');
  expect(store.read()?.opened[0]?.done.size).toBe(1);
  await fake.press('\u001b', 'q');
  await running;
});

it("says whose ticks remain when another window ticked before a quest's start over", async () => {
  const store = memoryStore();
  const [one, two] = [fakeTerminal(), fakeTerminal()];
  const running = [one, two].map(({ terminal }) =>
    runInteractive(catalog, store, terminal),
  );
  await one.press(...'refined diamond', '\r', 'x', 'r');
  await two.press(...'refined diamond', '\r', 'j', 'x');
  one.drawn();
  await one.press('\r');
  const text = one.drawn();
  expect(text).toContain('Another window ticked 1 row.');
  expect(text).not.toContain('Started over');
  // The other window's tick, not the one this window undid.
  expect([...(store.read()?.opened[0]?.done ?? [])]).toEqual([
    'REFINED_DIAMOND',
  ]);
  // With nothing ticked since, starting over says so.
  await one.press('r', '\r');
  expect(one.drawn()).toContain('Started over: Refined Diamond');
  await one.press('q');
  await two.press('q');
  await Promise.all(running);
});

it('confirms the count that is kept when another window changed the one typed over', async () => {
  const store = memoryStore();
  const [one, two] = [fakeTerminal(), fakeTerminal()];
  const open = ({ terminal }: typeof one) =>
    runInteractive(catalog, store, terminal);
  const first = open(one);
  // Tiger takes 128 Raw Chicken.
  await one.press(...'tiger', '\u001b[C', '\r', '5', '\r');
  // The other window resumes the quest.
  const second = open(two);
  await two.press('\r');
  await one.press('0');
  await two.press('7', '\r');
  one.drawn();
  await one.press('\r');
  expect(one.drawn()).toContain(
    'Raw Chicken 7 in hand · 121 left · changed by another window',
  );
  await one.press('q');
  await two.press('q');
  await Promise.all([first, second]);
});

it('changes no quest while the window is too small to show it, and still quits', async () => {
  const store = memoryStore();
  const fake = fakeTerminal();
  const running = runInteractive(catalog, store, fake.terminal);
  const ticked = () => store.read()?.opened[0]?.done.size;
  await fake.press(...'refined diamond', '\r', 'x', 'r');

  // Keys that arrive before the small window is drawn, and after.
  fake.resize(14);
  await fake.press('\r');
  expect(fake.drawn()).toContain('40 × 15 is the smallest window.');
  await fake.press('r', '\r', 'x');
  expect(ticked()).toBe(1);

  // The question is gone from the window once it is large enough again.
  fake.resize(20);
  await fake.press('r');
  expect(fake.drawn()).toContain('Start over?');
  fake.resize(14);
  await fake.redraw();
  fake.resize(20);
  await fake.redraw();
  fake.drawn();
  await fake.press('\r');
  expect(ticked()).toBe(1);
  expect(fake.drawn()).toContain('Ways to get it');

  await fake.press('\u001b');
  fake.resize(14);
  await fake.press('xq');
  await expect(running).resolves.toBeUndefined();
  expect(ticked()).toBe(1);
});

it('drops the question when the window shrinks back to a size it was drawn at', async () => {
  const store = memoryStore();
  const fake = fakeTerminal();
  const running = runInteractive(catalog, store, fake.terminal);
  await fake.press(...'refined diamond', '\r', 'x');
  fake.resize(14);
  await fake.redraw();

  // Neither resize is drawn before the key after it.
  fake.resize(20);
  fake.pressNow('r');
  fake.resize(14);
  await fake.press('\r');
  expect(store.read()?.opened[0]?.done.size).toBe(1);
  await fake.press('\u0003');
  await running;
});

it('drops the question when the window shrinks and grows back before a redraw', async () => {
  const store = memoryStore();
  const fake = fakeTerminal();
  const running = runInteractive(catalog, store, fake.terminal);
  await fake.press(...'refined diamond', '\r', 'x', 'r');
  fake.resizeAndTell(14);
  fake.resizeAndTell(20);
  await fake.press('\r');
  expect(store.read()?.opened[0]?.done.size).toBe(1);
  await fake.press('\u0003');
  await running;
});

it('opens nothing in a window that starts too small', async () => {
  const store = memoryStore();
  const fake = fakeTerminal(14);
  const running = runInteractive(catalog, store, fake.terminal);
  await fake.press(...'refined diamond', '\r');
  expect(store.read()).toBeUndefined();
  await fake.press('\u0003');
  await running;
});

it('opens over quests it cannot read, saying so on screen and when it ends', async () => {
  const error = new Error('damaged');
  const store: QuestStore = {
    ...memoryStore(),
    read: () => {
      throw error;
    },
  };
  const fake = fakeTerminal();
  const running = runInteractive(catalog, store, fake.terminal);
  await fake.press(...'refined diamond', '\r');
  const quest = fake.drawn();
  expect(quest).toContain("⚠ not saved: quests can't be read");
  expect(quest).toContain('Quest accepted: Refined Diamond');
  await fake.press('q');
  await expect(running).resolves.toEqual({ unsaved: error });
});
