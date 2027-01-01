import { hash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { DATA_SCHEMAS } from './packages/core/src/data-schemas.ts'

/**
 * Each data file's SHA-256, by the file's name, once its content has passed its schema. Both
 * packages bundle the loader, so each build gives it these, and it checks only that it reads
 * the same bytes.
 */
const hashes = Object.fromEntries(
  Object.entries(DATA_SCHEMAS).map(([name, schema]) => {
    const bytes = readFileSync(new URL(`./packages/core/data/${name}.json`, import.meta.url))
    schema.parse(JSON.parse(bytes.toString()))
    return [name, hash('sha256', bytes)]
  }),
)

export const snapshotDefines = { EMERALD_HASHES: JSON.stringify(hashes) }
