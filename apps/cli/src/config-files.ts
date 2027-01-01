// The JSON files `emerald` keeps for each user: where they live, and how their text is read.
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';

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

/**
 * Refuses a `__proto__` key while JSON is parsed. Zod's records skip that key without
 * checking its value, so a shape check would let anything under it through.
 */
function refuseProtoKey(key: string, value: unknown) {
  if (key === '__proto__') {
    throw new SyntaxError('The JSON holds a `__proto__` key.');
  }
  return value;
}

/**
 * A file's text as JSON of the shape `is` checks for; undefined when it is anything else, or
 * holds a `__proto__` key.
 */
export function parseJson<Shape>(
  is: (value: unknown) => value is Shape,
  text: string,
): Shape | undefined {
  let value: unknown;
  try {
    // Notepad and Windows PowerShell 5.1 can save UTF-8 with a byte order mark.
    value = JSON.parse(text.replace(/^\uFEFF/, ''), refuseProtoKey);
  } catch {
    return undefined;
  }
  return is(value) ? value : undefined;
}
