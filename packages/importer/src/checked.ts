import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'

/**
 * Whether a value holds a `__proto__` key at any depth. Zod's records skip that key without
 * checking what it holds, so a value kept after a check must not have one. The core's
 * `validate.ts` has the same rule for the files it loads.
 */
const holdsProtoKey = (value: unknown): boolean =>
  typeof value === 'object' &&
  value !== null &&
  (Object.hasOwn(value, '__proto__') || Object.values(value).some(holdsProtoKey))

/**
 * Whether a value fits a schema. Use it for a value the importer keeps: it keeps the value it
 * checked and never Zod's parsed copy, whose keys follow the schema's order, so the data files
 * would change with it. `read` in `neu.ts` is the one exception, and says why.
 *
 * @param schema - A schema that transforms nothing, so a value that fits has its type.
 * @param value - The value to check.
 */
export const fits = <Schema extends z.ZodType>(schema: Schema, value: unknown): value is z.infer<Schema> =>
  firstProblem(schema, value) === undefined

/**
 * The first thing wrong with a value, in Zod's words, or `undefined` when it fits. A value
 * that holds a `__proto__` key never fits.
 */
function firstProblem(schema: z.ZodType, value: unknown): string | undefined {
  const { error } = schema.safeParse(value)
  if (error) {
    return z.prettifyError({ issues: error.issues.slice(0, 1) })
  }
  return holdsProtoKey(value) ? '✖ It holds a `__proto__` key' : undefined
}

/**
 * Throws unless a value fits a schema, which then gives the value its type.
 *
 * @param describe - Words the error from the first thing that does not fit.
 */
export function assertFits<Schema extends z.ZodType>(
  schema: Schema,
  value: unknown,
  describe: (problem: string) => string,
): asserts value is z.infer<Schema> {
  const problem = firstProblem(schema, value)
  if (problem !== undefined) {
    throw new Error(describe(problem))
  }
}

const offModel = (label: string, problem: string) => `${label} does not fit the model:\n${problem}`

/**
 * Checks one record against its model schema.
 *
 * @param schema - The schema of the record.
 * @param record - The record to check.
 * @param label - Names the record in the answer.
 * @returns The first thing wrong with the record, or `undefined` when it fits.
 */
export function misfit(schema: z.ZodType, record: unknown, label: string): string | undefined {
  const problem = firstProblem(schema, record)
  return problem && offModel(label, problem)
}

/**
 * Checks a value against its schema.
 *
 * @param label - Names the value in the error.
 * @returns The value itself, never Zod's copy; see {@link fits}.
 * @throws Error naming the first thing that does not fit.
 */
export function checked<Schema extends z.ZodType>(schema: Schema, value: unknown, label: string): z.infer<Schema> {
  assertFits(schema, value, (problem) => offModel(label, problem))
  return value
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
 * error names the file and the first thing that does not fit.
 */
export async function readJson<Shape extends z.ZodType>(
  directory: string,
  file: string,
  shape: Shape,
): Promise<z.infer<Shape>> {
  const content: unknown = JSON.parse(await readFile(join(directory, file), 'utf8'))
  assertFits(shape, content, (problem) => `${file} does not fit the shape the importer reads:\n${problem}`)
  return content
}
