import { Compile } from 'typebox/compile';
import { MetaSchema, SnapshotSchema } from './snapshot.ts';

// Compiled once: `Value.Check` interprets the schema on every call, which took about
// 300 ms on the committed snapshot against 13 ms compiled.
const snapshotCheck = Compile(SnapshotSchema);
const metaCheck = Compile(MetaSchema);

/** Checks both parsed files against the model, throwing an error naming the first invalid file. */
export function checkRecords(snapshot: unknown, meta: unknown) {
  if (!snapshotCheck.Check(snapshot)) {
    throw new Error('Invalid item-catalog records in snapshot.json.');
  }
  if (!metaCheck.Check(meta)) {
    throw new Error('Invalid item-catalog records in snapshot.meta.json.');
  }
  return { snapshot, meta };
}
