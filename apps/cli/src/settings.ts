// The settings `emerald` keeps between runs, in one JSON file per user. `emerald config` writes
// them, and every command reads them when it loads the catalog.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { LevelStyleSchema } from '@r0cksolid/emerald-core';
import { Type } from 'typebox';
import type { Static } from 'typebox';
import { configPath, isMissing, parseJson } from './config-files.ts';

const SettingsSchema = Type.Object(
  { levels: Type.Optional(LevelStyleSchema) },
  { additionalProperties: false },
);

/** What the user has chosen; anything left out takes its default. */
export type Settings = Static<typeof SettingsSchema>;

/** Where the settings live, as {@link configPath} places it. */
export const settingsPath = () => configPath('settings.json');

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
  const settings = parseJson(SettingsSchema, text);
  if (!settings) {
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
