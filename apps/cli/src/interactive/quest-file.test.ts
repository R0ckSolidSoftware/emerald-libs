import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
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
const write = (text: string) => {
  mkdirSync(dirname(questFilePath()), { recursive: true });
  writeFileSync(questFilePath(), text);
};

it('reads back what it saved over an earlier list, and nothing before the first save', () => {
  expect(questFile.read()).toBeUndefined();
  const terminator = {
    id: 'TERMINATOR',
    count: 2,
    done: new Set(['NULL_BLADE', 'TIGER;4']),
  };
  questFile.save([{ id: 'ZEALOT_MONSTER', count: 1, done: new Set() }]);
  questFile.save([terminator]);
  expect(questFile.read()).toEqual([terminator]);
  // The temporary file it writes first is gone.
  expect(readdirSync(dirname(questFilePath()))).toEqual(['quests.json']);
});

it('reads a file saved with a byte order mark', () => {
  write('\uFEFF{"quests":[]}');
  expect(questFile.read()).toEqual([]);
});

it.each([
  ['cut short', '{"quests":[{"item"'],
  // What a later version could store: a count in hand.
  ['in a newer shape', '{"quests":[{"item":"A","count":1,"have":{"B":3}}]}'],
])('names a file %s rather than reading it as empty', (_, text) => {
  write(text);
  expect(() => questFile.read()).toThrow(questFilePath());
});
