// The JSON files `emerald` keeps for each user: where they live, and how their text is read.
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import type { Static, TSchema } from 'typebox';
import { Value } from 'typebox/value';

/**
 * Where a file of this name lives: `emerald/` in the platform's per-user configuration
 * directory. A relative `XDG_CONFIG_HOME` is ignored, as the XDG spec says, so the path
 * never depends on the directory a command runs in.
 */
export function configPath(name: string): string {
  const { XDG_CONFIG_HOME: xdg, APPDATA: appData } = process.env;
  const base =
    (xdg && isAbsolute(xdg) && xdg) ||
    (process.platform === 'win32' && appData) ||
    join(homedir(), '.config');
  return join(base, 'emerald', name);
}

/** Whether an error says a file doesn't exist. */
export const isMissing = (error: unknown) =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT';

/** A file's text as JSON of the schema's shape; undefined when it is anything else. */
export function parseJson<Schema extends TSchema>(
  schema: Schema,
  text: string,
): Static<Schema> | undefined {
  let value: unknown;
  try {
    // Notepad and Windows PowerShell 5.1 can save UTF-8 with a byte order mark.
    value = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return undefined;
  }
  return Value.Check(schema, value) ? value : undefined;
}
