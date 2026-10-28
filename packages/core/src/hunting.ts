// How an attribute shard is hunted: one method per line, read from the wording the
// Attribute Menu and NEU's drop notes share.
import { Type, type Static } from 'typebox';
import type { DeepReadonly, ItemCatalog } from './catalog.ts';
import type { DropSource } from './model.ts';

/**
 * One way to hunt a shard. A line in none of the set wordings is `other`, kept as written,
 * since the menu also names shops, bosses and the Critter Safari in free prose.
 */
export const HuntSchema = Type.Union([
  // "Catch with Lasso.", "Catch with a Fishing Net."
  Type.Object(
    { kind: Type.Literal('catch'), tool: Type.String() },
    { additionalProperties: false },
  ),
  // "Place Hunting Traps in Galatea. (On Land)."
  Type.Object(
    {
      kind: Type.Literal('trap'),
      place: Type.String(),
      condition: Type.Optional(Type.String()),
    },
    { additionalProperties: false },
  ),
  // "Charm Howling Spirit or Pack Spirit."
  Type.Object(
    { kind: Type.Literal('charm'), mobs: Type.String() },
    { additionalProperties: false },
  ),
  // "Kill Bal while using Salts."
  Type.Object(
    { kind: Type.Literal('salts'), mobs: Type.String() },
    { additionalProperties: false },
  ),
  Type.Object(
    { kind: Type.Literal('other'), text: Type.String() },
    { additionalProperties: false },
  ),
]);
export type Hunt = Static<typeof HuntSchema>;

/**
 * Reads one line naming a hunting method, such as `Place Hunting Traps in Spring Path.`
 *
 * @param line - One method's line, without NEU's leading ` - `.
 * @returns The method it names, or `other` holding the line as written.
 */
export function huntOf(line: string): Hunt {
  const text = line.trim().replace(/\s*\.$/, '');
  const tool = /^Catch with (?:an? )?(.+)$/.exec(text)?.[1];
  if (tool) return { kind: 'catch', tool };
  const trap = /^Place (?:Hunting )?Traps in (.+?)\s*\.?\s*(?:\((.+)\))?$/.exec(
    text,
  );
  if (trap?.[1])
    return {
      kind: 'trap',
      place: trap[1],
      ...(trap[2] && { condition: trap[2] }),
    };
  const charm = /^Charm (.+)$/.exec(text)?.[1];
  if (charm) return { kind: 'charm', mobs: charm };
  const salts = /^Kill (.+?) while using\s+Salts$/.exec(text)?.[1];
  if (salts) return { kind: 'salts', mobs: salts };
  return { kind: 'other', text: line.trim() };
}

/**
 * The methods a drop's notes name, in their order. A note starts with ` - `, and NEU
 * wraps a long one onto lines without it, which are joined back before reading.
 *
 * @param notes - A drop source's notes.
 */
export function huntsInNotes(notes: readonly string[]): readonly Hunt[] {
  const joined = notes.reduce<string[]>((all, line) => {
    const last = all.at(-1);
    const text = line.replace(/^\s*-\s*/, '').trim();
    if (/^\s*-\s/.test(line) || last === undefined) all.push(text);
    else all[all.length - 1] = `${last} ${text}`;
    return all;
  }, []);
  return joined.map((note) => huntOf(note));
}

/**
 * What a drop's notes say about hunting its shard, when it is a hunt rather than a drop: an
 * attribute shard's drop table whose notes name at least one set method, such as a
 * Zealot's `Catch with Pocket Black Hole`. A shard dropped outright, such as by a slayer
 * boss or from a Tree Gift, has notes naming none, and stays a drop.
 *
 * @returns The methods its notes name, then any other note as `other`, which tells how
 * else to get the shard rather than how to hunt this mob. A fusion note is left out, as
 * the shard's fusing lines state it. Empty for a drop.
 */
export function huntsOfDrop(
  catalog: ItemCatalog,
  source: DeepReadonly<DropSource>,
): readonly Hunt[] {
  if (catalog.summaryOf(source.item)?.category !== 'shard') return [];
  const hunts = huntsInNotes(source.notes).filter(
    (hunt) => !(hunt.kind === 'other' && hunt.text.startsWith('Fusing')),
  );
  return hunts.some((hunt) => hunt.kind !== 'other') ? hunts : [];
}
