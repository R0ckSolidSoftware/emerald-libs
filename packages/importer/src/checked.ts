import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Static, TSchema } from 'typebox';
import { Value } from 'typebox/value';

/**
 * Checks one record against its model schema.
 *
 * @param schema - The schema of the record.
 * @param record - The record to check.
 * @param label - Names the record in the answer.
 * @returns The first thing wrong with the record, or `undefined` when it fits.
 */
export function misfit(
  schema: TSchema,
  record: unknown,
  label: string,
): string | undefined {
  const [error] = Value.Errors(schema, record);
  return (
    error &&
    `${label} does not fit the model: ${error.instancePath} ${error.message}`
  );
}

/**
 * Reads one JSON file of a source checkout and checks it against the shape the importer
 * reads.
 *
 * @param directory - The checkout.
 * @param file - The file's path in the checkout, which names it in an error.
 * @param shape - The fields the importer reads.
 * @returns The file's content.
 * @throws Error when the file is missing, is not JSON, or does not fit the shape; a shape
 * error names the file and the path into it.
 */
export async function readJson<Shape extends TSchema>(
  directory: string,
  file: string,
  shape: Shape,
): Promise<Static<Shape>> {
  const content: unknown = JSON.parse(
    await readFile(join(directory, file), 'utf8'),
  );
  if (Value.Check(shape, content)) {
    return content;
  }
  const [error] = Value.Errors(shape, content);
  throw new Error(
    `${file} does not fit the shape the importer reads: ${error?.instancePath} ${error?.message}`,
  );
}
