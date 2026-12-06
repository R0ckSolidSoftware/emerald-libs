/** A caught value's message, for a failure the importer reports as text. */
export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** Whether a caught error says a file or program doesn't exist. */
export const isMissing = (error: unknown) =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT';
