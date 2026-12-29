import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import type { Terminal } from '@earendil-works/pi-tui';
import { loadItemCatalog } from '@r0cksolid/emerald-core/loader';
import { expect, it } from 'vitest';
import type { Opened } from './opened.ts';
import type { QuestStore } from './quest-file.ts';
import { runInteractive } from './terminal.ts';

const fixture = fileURLToPath(
  new URL('../../../../packages/core/testing/snapshot/', import.meta.url),
);
const catalog = await loadItemCatalog(fixture, null);

/** A terminal of `rows` lines that records what is drawn and lets the test press keys. */
function fakeTerminal(rows = 20) {
  let press: (data: string) => void = () => {};
  let written = '';
  let everything = '';
  const terminal: Terminal = {
    start: (onInput) => {
      press = onInput;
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
    /** Changes the terminal's height, as a resize does, without drawing. */
    resize: (height: number) => {
      rows = height;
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

/** A store in memory; a test sets `broken` to make reading or saving fail. */
function memoryStore(): QuestStore & {
  held: readonly Opened[] | undefined;
  broken?: 'read' | 'save' | undefined;
} {
  return {
    held: undefined,
    read() {
      if (this.broken === 'read') {
        throw new Error('damaged');
      }
      return this.held;
    },
    save(opened) {
      if (this.broken === 'save') {
        throw new Error('disk full');
      }
      this.held = opened;
    },
  };
}

/** What the store holds, as each entry's item and how many ticks it has. */
const progress = ({ held }: ReturnType<typeof memoryStore>) =>
  held?.map(({ id, done }) => [id, done.size]);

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
  await fake.press(...Array(4).fill('\u001b[6~'));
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

it("keeps another window's changes to other quests, and to the same one", async () => {
  const store = memoryStore();
  const [one, two] = [fakeTerminal(), fakeTerminal()];
  const runs = [one, two].map(({ terminal }) =>
    runInteractive(catalog, store, terminal),
  );
  await one.press(...'refined diamond', '\r', 'x');
  await two.press(...'tiger', '\r', 'x');
  await one.press('\u001b[A', 'x');
  await two.press('\u000b', ...'refined diamond', '\r');
  expect(progress(store)).toEqual([
    ['REFINED_DIAMOND', 0],
    ['TIGER;0', 1],
  ]);
  await one.press('q');
  await two.press('q');
  await Promise.all(runs);
});

it('never saves over a store it cannot read, and saves once it can', async () => {
  const store = memoryStore();
  store.broken = 'read';
  const fake = fakeTerminal();
  const running = runInteractive(catalog, store, fake.terminal);
  await fake.press(...'refined diamond', '\r', 'x');
  expect(fake.drawn()).toContain("⚠ not saved: quests can't be read");
  expect(store.held).toBeUndefined();

  store.broken = undefined;
  await fake.press('\u001b[A');
  expect(progress(store)).toEqual([['REFINED_DIAMOND', 1]]);
  store.broken = 'read';
  await fake.press('q');
  await expect(running).resolves.toMatchObject({
    unsaved: { message: 'damaged' },
  });
});

it('saves what a failed save left out on a later key', async () => {
  const store = memoryStore();
  store.held = [];
  store.broken = 'save';
  const fake = fakeTerminal();
  const running = runInteractive(catalog, store, fake.terminal);
  await fake.press(...'refined diamond', '\r', 'x');
  expect(fake.drawn()).toContain("⚠ not saved: quests can't be written");

  store.broken = undefined;
  await fake.press('q');
  expect(progress(store)).toEqual([['REFINED_DIAMOND', 1]]);
  await expect(running).resolves.toBeUndefined();
});
