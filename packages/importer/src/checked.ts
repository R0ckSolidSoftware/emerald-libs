import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';

/**
 * Whether a value fits a schema. The importer keeps the value it checked and never Zod's
 * parsed copy, whose keys follow the schema's order: the data files would change with it.
 *
 * @param schema - A schema that transforms nothing, so a value that fits has its type.
 * @param value - The value to check.
 */
export const fits = <Schema extends z.ZodType>(
  schema: Schema,
  value: unknown,
): value is z.infer<Schema> => schema.safeParse(value).success;

/** The first thing wrong with a value, in Zod's words, or `undefined` when it fits. */
export function firstProblem(
  schema: z.ZodType,
  value: unknown,
): string | undefined {
  const { error } = schema.safeParse(value);
  return error && z.prettifyError({ issues: error.issues.slice(0, 1) });
}

/**
 * Checks one record against its model schema.
 *
 * @param schema - The schema of the record.
 * @param record - The record to check.
 * @param label - Names the record in the answer.
 * @returns The first thing wrong with the record, or `undefined` when it fits.
 */
export function misfit(
  schema: z.ZodType,
  record: unknown,
  label: string,
): string | undefined {
  const problem = firstProblem(schema, record);
  return problem && `${label} does not fit the model:\n${problem}`;
}

/**
 * Checks a value against its schema.
 *
 * @param label - Names the value in the error.
 * @returns The value itself, never Zod's copy; see {@link fits}.
 * @throws Error naming the first thing that does not fit.
 */
export function checked<Schema extends z.ZodType>(
  schema: Schema,
  value: unknown,
  label: string,
): z.infer<Schema> {
  if (fits(schema, value)) {
    return value;
  }
  throw new Error(misfit(schema, value, label));
}

/**
 * Reads one JSON file of a source checkout and checks it against the shape the importer
 * reads.
 *
 * @param directory - The checkout.
 * @param file - The file's path in the checkout, which names it in an error.
 * @param shape - The fields the importer reads.
 * @returns The file's content, with any fields the shape doesn't list.
 * @throws Error when the file is missing, is not JSON, or does not fit the shape; a shape
 * error names the file and the path into it.
 */
export async function readJson<Shape extends z.ZodType>(
  directory: string,
  file: string,
  shape: Shape,
): Promise<z.infer<Shape>> {
  const content: unknown = JSON.parse(
    await readFile(join(directory, file), 'utf8'),
  );
  if (fits(shape, content)) {
    return content;
  }
  throw new Error(
    `${file} does not fit the shape the importer reads:\n${firstProblem(shape, content)}`,
  );
}
