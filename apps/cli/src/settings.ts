// The settings `emerald` keeps between runs, in one JSON file per user. `emerald config` writes
// them, and every command reads them when it loads the catalog.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { LevelStyleSchema } from '@r0cksolid/emerald-core';
import { Type } from 'typebox';
import type { Static } from 'typebox';
import { Value } from 'typebox/value';

const SettingsSchema = Type.Object(
  { levels: Type.Optional(LevelStyleSchema) },
  { additionalProperties: false },
);

/** What the user has chosen; anything left out takes its default. */
export type Settings = Static<typeof SettingsSchema>;

/**
 * Where the settings live: the platform's per-user configuration directory. A relative
 * `XDG_CONFIG_HOME` is ignored, as the XDG spec says, so the path never depends on the
 * directory a command runs in.
 */
export function settingsPath(): string {
  const { XDG_CONFIG_HOME: xdg, APPDATA: appData } = process.env;
  const base =
    (xdg && isAbsolute(xdg) && xdg) ||
    (process.platform === 'win32' && appData) ||
    join(homedir(), '.config');
  return join(base, 'emerald', 'settings.json');
}

/** Whether an error says a file doesn't exist. */
const isMissing = (error: unknown) =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT';

/**
 * Reads the saved settings.
 *
 * @returns The settings, empty when none have been saved.
 * @throws Error naming the file when it can't be read as settings.
 */
export async function readSettings(): Promise<Settings> {
  const path = settingsPath();
  let text;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    if (isMissing(error)) {
      return {};
    }
    throw error;
  }
  let settings: unknown;
  try {
    // Notepad and Windows PowerShell 5.1 can save UTF-8 with a byte order mark.
    settings = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    settings = undefined;
  }
  if (!Value.Check(SettingsSchema, settings)) {
    throw new Error(`${path} holds no valid settings. Fix or delete it.`);
  }
  return settings;
}

/**
 * Saves settings over any saved before, creating the directory they live in.
 *
 * @param settings - Every setting to keep.
 */
export async function saveSettings(settings: Settings): Promise<void> {
  const path = settingsPath();
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(settings, null, 2)}\n`);
}
