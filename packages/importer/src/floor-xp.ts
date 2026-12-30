// The XP a run of each Catacombs floor gives before bonuses, which only the wiki states, in the
// infobox of the floor's page.
import { toRoman } from '@r0cksolid/emerald-core';
import type { FloorXp } from '@r0cksolid/emerald-core';
import type { WikiPage, WikiReader } from './wiki.ts';

const FLOORS = [1, 2, 3, 4, 5, 6, 7].map((floor) => ({
  floor,
  title: `The Catacombs - Floor ${toRoman(floor)}`,
}));

/**
 * The field of each mode, and the one that names its tab: the infobox numbers the fields of its
 * second tab, `tab2`, with a 2. An infobox without tabs is of the normal mode.
 */
const MODES = [
  {
    masterMode: false,
    field: 'base_xp',
    tab: 'tab',
    names: [undefined, 'Normal Mode'],
  },
  { masterMode: true, field: 'base_xp2', tab: 'tab2', names: ['Master Mode'] },
];

/** The infobox of a floor's page, up to the line that closes it. */
const INFOBOX = /^\{\{Infobox\/Dungeon[ _]floor\n(.*?)^\}\}/ms;

/** What the wiki doesn't read as wikitext: a comment, and text shown as it is written. */
const UNREAD = /<!--|<(?:nowiki|pre)\b/i;

/** A line of the infobox: one field, its value possibly empty. */
const FIELD = /^\|[ \t]*(\w+)[ \t]*=[ \t]*(.*?)[ \t]*$/;

/** A link or template with none inside it. */
const INNERMOST = /\[\[[^[\]{}]*\]\]|\{\{[^[\]{}]*\}\}/g;

/**
 * Whether a field's value ends on its line and holds no other field: every link and template
 * in it is closed, and every `|` is inside one.
 */
function isOneValue(value: string): boolean {
  // A space, so the brackets around one don't join up.
  const without = value.replaceAll(INNERMOST, ' ');
  return without === value ? !/[|[\]{}]/.test(value) : isOneValue(without);
}

/** Reads an amount as the infobox writes it: `80`, `2,400`, `10k` or `2.4k`. */
function amountOf(text: string): number | undefined {
  if (/^[1-9]\d*$|^[1-9]\d{0,2}(,\d{3})+$/.test(text)) {
    return Number(text.replaceAll(',', ''));
  }
  const [, whole, decimals = ''] =
    /^([1-9]\d*)(?:\.(\d{1,3}))?k$/.exec(text) ?? [];
  return whole === undefined
    ? undefined
    : Number(whole + decimals.padEnd(3, '0'));
}

/** Reads one floor's page. */
function floorXpOf({ title, text }: WikiPage, floor: number): FloorXp[] {
  const [whole, infobox] = INFOBOX.exec(text) ?? [];
  if (whole === undefined || infobox === undefined) {
    throw new Error(
      `The wiki page ${title} has no infobox of a dungeon floor.`,
    );
  }
  if (UNREAD.test(text.slice(0, text.indexOf(whole) + whole.length))) {
    throw new Error(
      `The wiki page ${title} has a comment or unread markup before the end of its infobox.`,
    );
  }
  // A line in another form could go on with the value above it, or name the tab.
  const fields = infobox
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => {
      const [, name, value = ''] = FIELD.exec(line) ?? [];
      if (name === undefined || !isOneValue(value)) {
        throw new Error(
          `The wiki page ${title} has an infobox line that isn't one field: ${line}`,
        );
      }
      return { name, value: value || undefined };
    });
  const valueOf = (wanted: string) => {
    const [field, ...others] = fields.filter(({ name }) => name === wanted);
    if (others.length > 0) {
      throw new Error(`The wiki page ${title} gives ${wanted} twice.`);
    }
    return field?.value;
  };
  // One in another place, or for another mode, would otherwise go unseen.
  const read = fields.filter(({ name }) =>
    MODES.some(({ field }) => field === name),
  );
  if (text.split(/\|\s*base_xp/).length - 1 !== read.length) {
    throw new Error(
      `The wiki page ${title} gives a base XP outside the known fields of its infobox.`,
    );
  }
  return MODES.flatMap(({ masterMode, field, tab, names }) => {
    const value = valueOf(field);
    if (value === undefined) {
      return [];
    }
    const baseXp = amountOf(value);
    const mode = valueOf(tab);
    if (
      baseXp === undefined ||
      !Number.isSafeInteger(baseXp) ||
      !names.includes(mode)
    ) {
      throw new Error(
        `The wiki page ${title} doesn't give its ${field} in the known form: ${value}, in the tab ${mode}.`,
      );
    }
    return [{ floor, masterMode, baseXp }];
  });
}

/**
 * Reads the base XP of a run from the wiki's page of each Catacombs floor.
 *
 * @param wiki - Reads the pages.
 * @returns One record per floor and mode the wiki states it for, by floor, the normal mode
 * before Master Mode.
 * @throws Error when a page has no infobox, or one with a line that isn't a single field, or
 * gives a base XP in a form it doesn't know.
 */
export async function readFloorXp(
  wiki: WikiReader,
): Promise<readonly FloorXp[]> {
  const pages = await wiki(FLOORS.map(({ title }) => [title]));
  return FLOORS.flatMap(({ floor, title }, index) => {
    const page = pages[index];
    if (!page) {
      throw new Error(`No wiki page was read for ${title}.`);
    }
    return floorXpOf(page, floor);
  });
}
