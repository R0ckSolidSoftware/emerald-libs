/** Any value JSON text can hold, which a reader narrows by its `typeof` or a schema. */
export type Json = string | number | boolean | null | Array<Json> | JsonObject

/** A JSON object, whose keys are whatever the text had. */
export type JsonObject = { readonly [key: string]: Json }

/** Whether a value is a JSON object, which an array or `null` is not. */
export const isJsonObject = (value: Json | undefined): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * Whether a value holds only what JSON text can, at any depth. It keeps a list of what is
 * left to look at instead of calling itself, which would overflow on JSON that nests deeply.
 */
function isJson(value: unknown): value is Json {
  const left = [value]
  while (left.length > 0) {
    const next = left.pop()
    if (typeof next === 'object' && next !== null) {
      for (const inner of Object.values(next)) {
        left.push(inner)
      }
    } else if (next !== null && !['string', 'number', 'boolean'].includes(typeof next)) {
      return false
    }
  }
  return true
}

/**
 * Parses JSON text.
 *
 * @throws Error when the text is not JSON.
 */
export function parseJsonText(text: string): Json {
  const value: unknown = JSON.parse(text)
  // `JSON.parse` returns nothing else; the check gives its result a type.
  if (!isJson(value)) {
    throw new TypeError('The text parsed to something JSON cannot hold.')
  }
  return value
}

/**
 * Parses JSON from bytes that must be UTF-8.
 *
 * @param bytes - The body.
 * @returns The parsed value.
 * @throws Error when the bytes are not UTF-8 or not JSON.
 */
export function parseJson(bytes: Uint8Array): Json {
  return parseJsonText(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
}

/**
 * Reads a nested property of parsed JSON.
 *
 * @param value - Parsed JSON.
 * @param keys - The property names, outermost first.
 * @returns The value, or `undefined` when any step is not an object.
 */
export function at(value: Json | undefined, ...keys: Array<string>): Json | undefined {
  return keys.reduce<Json | undefined>(
    (current, key) => (isJsonObject(current) && Object.hasOwn(current, key) ? current[key] : undefined),
    value,
  )
}
