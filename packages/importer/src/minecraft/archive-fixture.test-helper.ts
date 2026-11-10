import { zipSync, strToU8 } from 'fflate';

/**
 * Encodes original test resources using the importer package's existing ZIP dependency.
 * The bytes are the same on every run and machine, so hashes of them are stable too.
 */
export function syntheticArchive(
  entries: Record<string, string | Uint8Array>,
): Uint8Array {
  return zipSync(
    Object.fromEntries(
      Object.entries(entries).map(([name, bytes]) => [
        name,
        typeof bytes === 'string' ? strToU8(bytes) : bytes,
      ]),
    ),
    // fflate stamps entries with the current time unless told otherwise, and writes it as
    // local time; a date built from local fields encodes the same in every time zone.
    { mtime: new Date(2020, 0, 1) },
  );
}
