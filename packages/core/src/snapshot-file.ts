/** Snapshot format this build reads and writes. Bump it on any incompatible model change. */
export const SCHEMA_VERSION = 18;

/**
 * Parses one snapshot file and checks its schema version. Nothing else is checked.
 *
 * @param text - The JSON to parse.
 * @param name - The file to name in errors.
 * @returns The parsed content, known only to carry this build's schema version.
 * @throws Error naming the file when it cannot be parsed, or when its `schemaVersion` is not
 * {@link SCHEMA_VERSION}.
 */
export function parseVersioned(text: string, name: string): unknown {
  let content: unknown;
  try {
    content = JSON.parse(text);
  } catch (error) {
    // A bare SyntaxError does not say which of the two files is broken.
    throw new Error(
      `Item-catalog file ${name} could not be parsed: ${String(error)}`,
      { cause: error },
    );
  }
  const version =
    typeof content === 'object' &&
    content !== null &&
    'schemaVersion' in content
      ? content.schemaVersion
      : undefined;
  if (version !== SCHEMA_VERSION) {
    throw new Error(
      `Unsupported item-catalog schema version ${String(version)} in ${name}; this build reads version ${SCHEMA_VERSION}.`,
    );
  }
  return content;
}
