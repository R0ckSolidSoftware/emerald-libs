/** Builds a value on first use and keeps it for later ones. */
export function once<Value>(build: () => Value): () => Value {
  let value: Value | undefined;
  return () => (value ??= build());
}

/**
 * Answers each key on first use and keeps the answer for later ones. A key without an
 * answer is not kept, so asking for unknown ids never fills memory.
 */
export function onceEach<Key, Value>(
  answer: (key: Key) => Value,
): (key: Key) => Value {
  const known = new Map<Key, Value>();
  return (key) => {
    const kept = known.get(key);
    if (kept !== undefined) {
      return kept;
    }
    const value = answer(key);
    if (value !== undefined) {
      known.set(key, value);
    }
    return value;
  };
}
