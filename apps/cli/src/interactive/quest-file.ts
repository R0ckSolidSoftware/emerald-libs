// Where the interactive mode keeps what the player opened between runs: `quests.json`, beside
// the settings. It is a file of its own, so a damaged one never stops a command that reads
// the settings.
import {
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname } from 'node:path';
import { Type } from 'typebox';
import { messageOf } from '../command.ts';
import { configPath, isMissing, parseJson } from '../config-files.ts';
import { MAX_COUNT } from './opened.ts';
import type { Opened } from './opened.ts';

/**
 * Keeps what the player opened between runs. It is synchronous, so a save is on disk before
 * the next key, and quitting can't lose one.
 */
export type QuestStore = {
  /**
   * What was last saved; undefined when nothing was.
   *
   * @throws Error naming what could not be read.
   */
  readonly read: () => readonly Opened[] | undefined;
  /** Saves everything opened over what was saved before, or throws and leaves that whole. */
  readonly save: (opened: readonly Opened[]) => void;
};

/** `have` maps each ticked item to `true`, as many as the quest needs, leaving room for a count. */
const QuestsSchema = Type.Object(
  {
    quests: Type.Array(
      Type.Object(
        {
          item: Type.String(),
          count: Type.Integer({ minimum: 1, maximum: MAX_COUNT }),
          have: Type.Record(Type.String(), Type.Literal(true)),
        },
        { additionalProperties: false },
      ),
    ),
  },
  { additionalProperties: false },
);

/** Where the quests are saved. */
export const questFilePath = () => configPath('quests.json');

/** The user's own quests, in {@link questFilePath}. */
export const questFile: QuestStore = {
  read() {
    const path = questFilePath();
    let text;
    try {
      text = readFileSync(path, 'utf8');
    } catch (error) {
      if (isMissing(error)) {
        return undefined;
      }
      throw new Error(`${path} can't be read: ${messageOf(error)}`);
    }
    const saved = parseJson(QuestsSchema, text);
    if (!saved) {
      throw new Error(
        `${path} holds no quests this version can read. Fix, move or delete it.`,
      );
    }
    return saved.quests.map(({ item, count, have }) => ({
      id: item,
      count,
      done: new Set(Object.keys(have)),
    }));
  },
  save(opened) {
    const path = questFilePath();
    const quests = opened.map(({ id, count, done }) => ({
      item: id,
      count,
      have: Object.fromEntries([...done].map((each) => [each, true])),
    }));
    mkdirSync(dirname(path), { recursive: true });
    // Renaming a finished file into place means a reader, or a crash, never meets half of one.
    const temporary = `${path}.${process.pid}.tmp`;
    try {
      writeFileSync(temporary, `${JSON.stringify({ quests }, null, 2)}\n`);
      renameSync(temporary, path);
    } catch (error) {
      rmSync(temporary, { force: true });
      throw error;
    }
  },
};
