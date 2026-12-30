// Where the interactive mode keeps what the player opened, and the XP they entered, between
// runs: `quests.json`, beside the settings. It is a file of its own, so a damaged one never stops a command that reads
// the settings.
import { isUtf8 } from 'node:buffer';
import {
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname } from 'node:path';
import { Type } from 'typebox';
import type { Static } from 'typebox';
import { Value } from 'typebox/value';
import { messageOf } from '../command.ts';
import { configPath, isMissing, parseJson } from '../config-files.ts';
import { MAX_XP } from './levels.ts';
import { MAX_COUNT } from './opened.ts';
import type { Opened, Saved } from './opened.ts';

/**
 * Keeps what is {@link Saved} between runs. It is synchronous, so a save is on disk before
 * the next key, and quitting can't lose one.
 */
export type QuestStore = {
  /**
   * What was last saved, each opened item and count once; undefined when nothing was.
   *
   * @throws Error naming what could not be read.
   */
  readonly read: () => Saved | undefined;
  /** Saves everything over what was saved before, or throws and leaves that whole. */
  readonly save: (saved: Saved) => void;
};

/**
 * `have` maps each ticked item to `true`, as many as the quest needs, and `counts` each item
 * to how many the player entered. `xp` is that of {@link Saved}. It is always saved, even
 * empty, so that CLI 0.5.0 refuses the file: it would clear ticks of the quests it has no plan
 * for. Its own files have none.
 */
const QuestsSchema = Type.Object(
  {
    quests: Type.Array(
      Type.Object(
        {
          item: Type.String(),
          count: Type.Integer({ minimum: 1, maximum: MAX_COUNT }),
          have: Type.Record(Type.String(), Type.Literal(true)),
          counts: Type.Optional(
            Type.Record(
              Type.String(),
              Type.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER }),
            ),
          ),
        },
        { additionalProperties: false },
      ),
    ),
    xp: Type.Optional(
      Type.Record(Type.String(), Type.Integer({ minimum: 0, maximum: MAX_XP })),
    ),
  },
  { additionalProperties: false },
);

const isQuests = (value: unknown): value is Static<typeof QuestsSchema> =>
  Value.Check(QuestsSchema, value);

/** Where the quests are saved. */
export const questFilePath = () => configPath('quests.json');

/**
 * The user's own quests, in {@link questFilePath}. A file edited by hand can list an item and
 * count twice, which reads as one quest with the ticks and counts of both.
 */
export const questFile: QuestStore = {
  read() {
    const path = questFilePath();
    let bytes;
    try {
      bytes = readFileSync(path);
    } catch (error) {
      if (isMissing(error)) {
        return undefined;
      }
      throw new Error(`${path} can't be read: ${messageOf(error)}`);
    }
    // Decoding replaces a byte that isn't UTF-8, which would turn a tick into another item's.
    const saved = isUtf8(bytes)
      ? parseJson(isQuests, bytes.toString('utf8'))
      : undefined;
    if (!saved) {
      throw new Error(
        `${path} holds no quests this version can read. Fix, move or delete it.`,
      );
    }
    const quests = new Map<
      string,
      Opened & {
        readonly done: Set<string>;
        readonly counts: Map<string, number>;
      }
    >();
    for (const { item, count, have, counts = {} } of saved.quests) {
      const key = `${count} ${item}`;
      const quest = quests.get(key) ?? {
        id: item,
        count,
        done: new Set(),
        counts: new Map(),
      };
      Object.keys(have).forEach((ticked) => quest.done.add(ticked));
      Object.entries(counts).forEach(([id, held]) =>
        quest.counts.set(id, held),
      );
      quests.set(key, quest);
    }
    return {
      opened: [...quests.values()],
      xp: new Map(Object.entries(saved.xp ?? {})),
    };
  },
  save({ opened, xp }) {
    const path = questFilePath();
    const quests = opened.map(({ id, count, done, counts }) => ({
      item: id,
      count,
      have: Object.fromEntries([...done].map((each) => [each, true])),
      ...(counts.size > 0 && { counts: Object.fromEntries(counts) }),
    }));
    const content = { quests, xp: Object.fromEntries(xp) };
    mkdirSync(dirname(path), { recursive: true });
    // Renaming a finished file into place means a reader, or a crash, never meets half of one.
    const temporary = `${path}.${process.pid}.tmp`;
    try {
      writeFileSync(temporary, `${JSON.stringify(content, null, 2)}\n`);
      renameSync(temporary, path);
    } catch (error) {
      rmSync(temporary, { force: true });
      throw error;
    }
  },
};
