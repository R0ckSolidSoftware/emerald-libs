import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NO_PROGRESS, NOTHING_SAVED } from './opened.ts';
import { questFile, questFilePath } from './quest-file.ts';

let directory: string;
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'emerald-quests-'));
  vi.stubEnv('XDG_CONFIG_HOME', directory);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(directory, { recursive: true, force: true });
});

/** Writes the quest file by hand. */
const write = (content: string | Uint8Array) => {
  mkdirSync(dirname(questFilePath()), { recursive: true });
  writeFileSync(questFilePath(), content);
};

it('reads back what it saved over an earlier list, and nothing before the first save', () => {
  expect(questFile.read()).toBeUndefined();
  const terminator = {
    id: 'TERMINATOR',
    count: 2,
    done: new Set(['NULL_BLADE', 'TIGER;4']),
    counts: new Map([
      ['TIGER;4', 1],
      ['ENCHANTED_LAPIS', 9_000_000_000],
    ]),
  };
  questFile.save({
    ...NOTHING_SAVED,
    opened: [{ ...NO_PROGRESS, id: 'ZEALOT_MONSTER', count: 1 }],
  });
  const saved = { opened: [terminator], xp: new Map([['wolf', 150_000]]) };
  questFile.save(saved);
  expect(questFile.read()).toEqual(saved);
  // The temporary file it writes first is gone.
  expect(readdirSync(dirname(questFilePath()))).toEqual(['quests.json']);
});

// CLI 0.5.0 reads no file with an `xp`, and would clear ticks of the quests it has no plan for.
it('reads the file CLI 0.5.0 wrote, and saves one with an `xp` even when there is none', () => {
  const saved = `{
  "quests": [
    {
      "item": "TERMINATOR",
      "count": 1,
      "have": {
        "NULL_BLADE": true
      }
    },
    {
      "item": "ZEALOT_MONSTER",
      "count": 1,
      "have": {}
    }
  ]
}
`;
  write(saved);
  const read = questFile.read();
  expect(read).toEqual({
    opened: [
      {
        id: 'TERMINATOR',
        count: 1,
        done: new Set(['NULL_BLADE']),
        counts: new Map(),
      },
      { ...NO_PROGRESS, id: 'ZEALOT_MONSTER', count: 1 },
    ],
    xp: new Map(),
  });
  questFile.save(read ?? NOTHING_SAVED);
  expect(JSON.parse(readFileSync(questFilePath(), 'utf8'))).toEqual({
    ...JSON.parse(saved),
    xp: {},
  });
});

it('reads a file saved with a byte order mark', () => {
  write('\uFEFF{"quests":[]}');
  expect(questFile.read()).toEqual(NOTHING_SAVED);
});

it.each([
  ['cut short', '{"quests":[{"item"'],
  // What a later version could store.
  ['in a newer shape', '{"quests":[{"item":"A","count":1,"have":{},"xp":3}]}'],
  // Zod's records skip this key, so `false` would read as a tick.
  [
    'with a `__proto__` key',
    '{"quests":[{"item":"A","count":1,"have":{"__proto__":false}}]}',
  ],
  // One byte that is not UTF-8, which would read as another item's id.
  [
    'with a damaged character',
    Buffer.from(
      '{"quests":[{"item":"A","count":1,"have":{"\xFE":true}}]}',
      'latin1',
    ),
  ],
])('names a file %s rather than reading it as empty', (_, content) => {
  write(content);
  expect(() => questFile.read()).toThrow(questFilePath());
});

it('keeps the ticks and counts of a quest listed twice in one entry, where the first one was', () => {
  write(
    JSON.stringify({
      quests: [
        { item: 'A', count: 2, have: { x: true }, counts: { v: 3 } },
        { item: 'A', count: 1, have: {} },
        { item: 'A', count: 2, have: { y: true }, counts: { w: 4 } },
      ],
    }),
  );
  expect(questFile.read()?.opened).toEqual([
    {
      id: 'A',
      count: 2,
      done: new Set(['x', 'y']),
      counts: new Map([
        ['v', 3],
        ['w', 4],
      ]),
    },
    { ...NO_PROGRESS, id: 'A', count: 1 },
  ]);
});
