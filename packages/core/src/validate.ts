import { z } from 'zod';
import { MetaSchema, SnapshotSchema } from './snapshot.ts';

/**
 * Checks a parsed file against its schema, throwing an error that names the file and the
 * first thing wrong with it: a broken snapshot can hold thousands.
 */
function check<Schema extends z.ZodType>(
  schema: Schema,
  content: unknown,
  name: string,
): asserts content is z.infer<Schema> {
  const result = schema.safeParse(content);
  if (!result.success) {
    const problem = z.prettifyError({
      issues: result.error.issues.slice(0, 1),
    });
    throw new Error(`Invalid item-catalog records in ${name}.\n${problem}`);
  }
}

/**
 * Checks both parsed files against the model.
 *
 * @returns The files' own content, not Zod's copy of it, whose keys follow the schema's
 * order rather than the file's and whose arrays are frozen.
 * @throws Error naming the first invalid file, and the first problem in it.
 */
export function checkRecords(snapshot: unknown, meta: unknown) {
  check(SnapshotSchema, snapshot, 'snapshot.json');
  check(MetaSchema, meta, 'snapshot.meta.json');
  return { snapshot, meta };
}
