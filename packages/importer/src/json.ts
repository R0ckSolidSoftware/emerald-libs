/** Any value JSON text can hold, which a reader narrows by its `typeof` or a schema. */
export type Json = string | number | boolean | null | Array<Json> | JsonObject

/** A JSON object, whose keys are whatever the text had. */
export type JsonObject = { readonly [key: string]: Json }

/** Whether a value is a JSON object, which an array or `null` is not. */
export const isJsonObject = (value: Json | undefined): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Whether a value holds only what JSON text can, at any depth. */
function isJson(value: unknown): value is Json {
  switch (typeof value) {
    case 'string':
    case 'number':
    case 'boolean':
      return true
    case 'object':
      return value === null || Object.values(value).every(isJson)
    default:
      return false
  }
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
