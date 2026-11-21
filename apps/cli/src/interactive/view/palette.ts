// The palette: a search box over the screen, its results and what Enter on one does.
import { familyVariants } from '@r0cksolid/emerald-core';
import {
  destinationOf,
  entryId,
  paletteChoice,
  parseQuery,
  type Destination,
  type Entry,
  type State,
} from '../state.ts';
import { colours } from '../theme.ts';
import { region, type Kit } from './kit.ts';

/** What Enter on a palette row does, naming the screen it opens. */
function enterHint(destination: Destination, count: number): string {
  switch (destination) {
    case 'mob':
      return 'open mob';
    case 'npc':
      return 'open NPC';
    case 'greenhouse':
      return 'open mutation';
    case 'noWay':
      return 'open item';
    case 'quest':
      return count > 1 ? `start quest ×${count}` : 'start quest';
  }
}

/** The palette box, drawn with a kit. */
export function paletteView(kit: Kit) {
  const { catalog, t, pad, fill, spread, band, hints } = kit;
  const { rarityOf, nameOf, named, kindOf } = kit;

  /** A family row: its name, its variant range, and the variant ←/→ has picked. */
  function familyText(
    entry: Extract<Entry, { kind: 'family' }>,
    label: string,
    isSelected: boolean,
  ): string {
    type Member = (typeof entry.members)[number];
    const word = (member: Member) =>
      member.family.kind === 'pet'
        ? member.rarity.toLowerCase()
        : familyVariants([member.family], catalog.levels);
    const first = entry.members[0];
    const last = entry.members.at(-1);
    const picked = entry.members[entry.selected];
    const range =
      first && last
        ? `${word(first)}${first.family.kind === 'pet' ? ' → ' : '–'}${word(last)}`
        : '';
    let pick = '';
    if (picked && isSelected)
      pick = `   ${t.accent('◂')} ${t.title(word(picked))} ${t.accent('▸')}`;
    else if (picked && entry.selected > 0) pick = `   ${t.muted(word(picked))}`;
    return `${t.rarity(label, picked?.rarity ?? 'UNKNOWN')}  ${t.subtle(range)}${pick}`;
  }

  /**
   * The palette's lines, on the overlay surface, in a box of `rows` lines; `selectedLine`
   * is the selected entry's index in `lines`, none when no entry matches, and `pageSize`
   * is how many entries fit in its window, however many match. The window holds 3 to 9
   * entries, as many as its rows leave after its chrome, so once its rows leave room for
   * 3 it draws no more lines than `rows`.
   */
  function palette(
    state: State,
    width: number,
    rows: number,
  ): { lines: string[]; selectedLine: number | undefined; pageSize: number } {
    const open = state.palette;
    if (!open) return { lines: [], selectedLine: undefined, pageSize: 0 };
    const boxWidth = Math.min(76, width - 4);
    const inner = boxWidth - 2;
    const on = colours.overlay;
    const edge = (text: string) =>
      fill(t.border('│') + pad(text, inner) + t.border('│'), boxWidth, on);
    const line = (left: string, right: string) =>
      fill(t.border(left + '─'.repeat(inner) + right), boxWidth, on);
    const { query } = parseQuery(open.text);
    const choice = paletteChoice(catalog, open);
    const count = choice?.count ?? 1;
    const typed = open.text
      ? t.title(open.text) + band(' ', colours.accent, on)
      : band(' ', colours.accent, on) +
        t.subtle('What do you want to make?   try "terminator x2"');
    const head = [
      fill(
        t.border('╭─') +
          t.coins(' ★ ') +
          t.title('New quest ') +
          t.border('─'.repeat(Math.max(0, inner - 14)) + '╮'),
        boxWidth,
        on,
      ),
      edge(''),
      edge(`  ${t.accent('⌕')}  ${typed}`),
      edge(''),
      line('├', '┤'),
    ];
    const { entries, selected } = open;
    const foot = [
      line('├', '┤'),
      edge(
        hints(
          [
            ...(choice
              ? [['⏎', enterHint(choice.destination, count)] as const]
              : []),
            ['↑↓', 'choose'],
            entries[selected]?.kind === 'family'
              ? ['←→', 'variant']
              : ['×N', 'more'],
            ...(state.screen.kind === 'home' ? [] : [['esc', 'back'] as const]),
          ],
          inner,
          on,
        ),
      ),
      line('╰', '╯'),
    ];
    // Besides its head and foot, the palette shows up to two lines: the "Popular quests"
    // caption when nothing is typed, and either "Nothing matches" or the "N of M" count.
    const room = Math.max(
      3,
      Math.min(9, region(rows, head, foot).bodyRows - 2),
    );
    const lines = [...head];
    if (!query.trim())
      lines.push(
        edge(
          `  ${t.subtle(state.recent.length > 0 ? 'Recent and popular quests' : 'Popular quests')}`,
        ),
      );
    if (entries.length === 0)
      lines.push(
        edge(
          `  ${t.muted('Nothing matches')} ${t.text(`"${query}"`)}${t.muted('. Try fewer letters.')}`,
        ),
      );
    // Each row's name, kind and rarity, so rows that share a name and kind tell themselves apart.
    const looks = entries.map((entry) => {
      const id = entryId(entry);
      return {
        label:
          entry.kind === 'item'
            ? nameOf(id)
            : (entry.members[0]?.family.base ?? ''),
        kind: kindOf(id),
        rarity: rarityOf(id),
      };
    });
    let selectedLine: number | undefined;
    const firstShown = Math.max(
      0,
      Math.min(selected - room + 1, entries.length - room),
    );
    entries.slice(firstShown, firstShown + room).forEach((entry, offset) => {
      const index = firstShown + offset;
      const isSelected = index === selected;
      const id = entryId(entry);
      const look = looks[index];
      const twins = looks.filter(
        (each) =>
          each !== look &&
          each.label === look?.label &&
          each.kind === look.kind,
      );
      let twin = '';
      if (twins.length > 0 && entry.kind === 'item')
        twin = twins.some((each) => each.rarity === look?.rarity)
          ? `  ${t.subtle(id)}`
          : `  ${t.muted(rarityOf(id).toLowerCase())}`;
      const name =
        entry.kind === 'item'
          ? named(id) +
            twin +
            (isSelected && !twin.includes(id) ? `  ${t.subtle(id)}` : '')
          : familyText(entry, look?.label ?? '', isSelected);
      const noWay =
        entry.kind === 'item' && destinationOf(catalog, id) === 'noWay';
      const kind =
        (entry.kind === 'item' && entry.recent !== undefined && entry.recent > 1
          ? t.subtle(`×${entry.recent} `)
          : '') +
        (noWay ? t.subtle('no way · ') : '') +
        t.muted(look?.kind ?? '');
      if (isSelected) selectedLine = lines.length;
      const text = spread(
        ` ${isSelected ? t.accent('▸') : ' '} ${name}`,
        // A recent row, shown when nothing is typed, already shows its count.
        `${isSelected && query.trim() && count > 1 ? t.accent(`×${count}  `) : ''}${kind} `,
        inner,
      );
      lines.push(
        fill(
          t.border('│') +
            (isSelected ? band(text, colours.selection, on) : text) +
            t.border('│'),
          boxWidth,
          on,
        ),
      );
    });
    if (entries.length > room)
      lines.push(
        edge(`   ${t.subtle(`${selected + 1} of ${entries.length}`)}`),
      );
    lines.push(...foot);
    return { lines, selectedLine, pageSize: room };
  }

  return { palette };
}
