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
import { NO_PROGRESS } from './opened.ts';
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
  questFile.save([{ ...NO_PROGRESS, id: 'ZEALOT_MONSTER', count: 1 }]);
  questFile.save([terminator]);
  expect(questFile.read()).toEqual([terminator]);
  // The temporary file it writes first is gone.
  expect(readdirSync(dirname(questFilePath()))).toEqual(['quests.json']);
});

// CLI 0.5.0 refuses a file with anything more in it, so one without counts stays as it was.
it('reads the file CLI 0.5.0 wrote, and writes the same without counts', () => {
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
  const opened = questFile.read();
  expect(opened).toEqual([
    {
      id: 'TERMINATOR',
      count: 1,
      done: new Set(['NULL_BLADE']),
      counts: new Map(),
    },
    { ...NO_PROGRESS, id: 'ZEALOT_MONSTER', count: 1 },
  ]);
  questFile.save(opened ?? []);
  expect(readFileSync(questFilePath(), 'utf8')).toBe(saved);
});

it('reads a file saved with a byte order mark', () => {
  write('\uFEFF{"quests":[]}');
  expect(questFile.read()).toEqual([]);
});

it.each([
  ['cut short', '{"quests":[{"item"'],
  // What a later version could store.
  ['in a newer shape', '{"quests":[{"item":"A","count":1,"have":{},"xp":3}]}'],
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
  expect(questFile.read()).toEqual([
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
