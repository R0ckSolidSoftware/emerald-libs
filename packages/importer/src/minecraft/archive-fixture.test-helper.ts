import { zipSync, strToU8 } from 'fflate';

/** Encodes original test resources using the importer package's existing ZIP dependency. */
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
  );
}
