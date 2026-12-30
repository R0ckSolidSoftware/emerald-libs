// The data modules of the wiki are Lua files that return one table of plain values.

/** A plain Lua value. A table's positional values are under `1`, `2` and so on, as in Lua. */
export type LuaValue = string | number | boolean | LuaTable;
export type LuaTable = { readonly [key: string]: LuaValue };

/**
 * Whitespace and comments. It is matched apart from the token after it: in one pattern, a
 * character that starts no token would send the match back through every way to split them.
 */
const BLANK = /(?:\s+|--\[\[[^]*?\]\]|--(?!\[\[).*)*/y;
/** One token. */
const TOKEN =
  /(?<string>'(?:[^'\\\n]|\\['"\\])*'|"(?:[^"\\\n]|\\['"\\])*")|(?<number>-?\d+(?:\.\d+)?)|(?<name>[A-Za-z_]\w*)|(?<symbol>[{}[\]=,;])|(?<end>$)/y;

type Token = {
  readonly kind: 'string' | 'number' | 'name' | 'symbol' | 'end';
  /** As written, but a string without its quotes and escapes. */
  readonly text: string;
};

/** Splits a module into its tokens, the last of kind `end`. */
function tokensOf(module: string): readonly Token[] {
  const tokens: Token[] = [];
  const blank = new RegExp(BLANK);
  const token = new RegExp(TOKEN);
  while (tokens.at(-1)?.kind !== 'end') {
    blank.lastIndex = token.lastIndex;
    blank.exec(module);
    const at = blank.lastIndex;
    token.lastIndex = at;
    const groups = token.exec(module)?.groups;
    if (!groups) {
      const line = module.slice(0, at).split('\n').length;
      throw new Error(
        `Line ${line} of the Lua module holds more than plain values.`,
      );
    }
    const { string, number, name, symbol } = groups;
    if (string !== undefined) {
      const text = string.slice(1, -1).replaceAll(/\\(.)/g, '$1');
      tokens.push({ kind: 'string', text });
    } else if (number !== undefined) {
      tokens.push({ kind: 'number', text: number });
    } else if (name !== undefined) {
      tokens.push({ kind: 'name', text: name });
    } else if (symbol !== undefined) {
      tokens.push({ kind: 'symbol', text: symbol });
    } else {
      tokens.push({ kind: 'end', text: '' });
    }
  }
  return tokens;
}

/**
 * Reads a Lua module that returns one table of plain values: strings, numbers, booleans,
 * `nil` and tables of them.
 *
 * @param module - The module's source.
 * @returns The table.
 * @throws Error on anything else, such as an expression, a call or a second statement, and
 * on a key a table gives twice, so that no entry is lost unseen.
 */
export function readLuaTable(module: string): LuaTable {
  const tokens = tokensOf(module);
  let next = 0;
  const peek = (ahead = 0): Token =>
    tokens[next + ahead] ?? { kind: 'end', text: '' };
  const isSymbol = (text: string, ahead = 0) =>
    peek(ahead).kind === 'symbol' && peek(ahead).text === text;
  const fail = (): never => {
    throw new Error(
      `The Lua table breaks off at ${JSON.stringify(peek().text)}, its token ${next + 1}.`,
    );
  };
  const expect = (text: string) => {
    if (!isSymbol(text)) {
      fail();
    }
    next += 1;
  };

  const value = (): LuaValue => {
    if (isSymbol('{')) {
      return table();
    }
    const { kind, text } = peek();
    next += 1;
    if (kind === 'string') {
      return text;
    }
    if (kind === 'number') {
      return Number(text);
    }
    if (kind === 'name' && (text === 'true' || text === 'false')) {
      return text === 'true';
    }
    next -= 1;
    return fail();
  };

  /** The key an entry names, as `['key'] =`, `[1] =` or `key =`, if it names one. */
  const key = (): string | undefined => {
    if (isSymbol('[')) {
      next += 1;
      const { kind, text } = peek();
      if (kind !== 'string' && kind !== 'number') {
        fail();
      }
      next += 1;
      expect(']');
      expect('=');
      // Lua reads `[1.0]` and `[01]` as the key `[1]`.
      return kind === 'number' ? String(Number(text)) : text;
    }
    if (peek().kind === 'name' && isSymbol('=', 1)) {
      const { text } = peek();
      next += 2;
      return text;
    }
    return undefined;
  };

  const table = (): LuaTable => {
    expect('{');
    const entries = new Map<string, LuaValue>();
    // Apart from the entries, which a key given as `nil` is not among.
    const seen = new Set<string>();
    let position = 0;
    while (!isSymbol('}')) {
      const name = key() ?? String((position += 1));
      if (seen.has(name)) {
        throw new Error(`The Lua table gives ${name} twice.`);
      }
      seen.add(name);
      if (peek().kind === 'name' && peek().text === 'nil') {
        // It takes a position and holds nothing.
        next += 1;
      } else {
        entries.set(name, value());
      }
      if (!isSymbol('}')) {
        expect(isSymbol(';') ? ';' : ',');
      }
    }
    next += 1;
    return Object.fromEntries(entries);
  };

  if (peek().kind !== 'name' || peek().text !== 'return') {
    fail();
  }
  next += 1;
  const read = table();
  if (peek().kind !== 'end') {
    fail();
  }
  return read;
}
