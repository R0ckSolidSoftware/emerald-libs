// The palette: a search box over the screen, its results and what Enter on one does.
import { familyVariants } from '@r0cksolid/emerald-core';
import type { ItemCatalog } from '@r0cksolid/emerald-core';
import { number } from '../../format-ways.ts';
import { levelKind } from '../levels.ts';
import { inHand, isStarted } from '../opened.ts';
import { questOf, remaining } from '../quest.ts';
import { entryChoice, parseQuery, planned } from '../state.ts';
import type { Entry, State } from '../state.ts';
import { rarityName } from '../../namer.ts';
import { colours } from '../theme.ts';
import { region } from './kit.ts';
import type { Kit } from './kit.ts';
import { levelsView } from './levels.ts';

/** How far the quest a row resumes has come, such as `3/28`; empty when it starts one. */
function progressText(
  catalog: ItemCatalog,
  choice: ReturnType<typeof entryChoice>,
): string {
  if (choice.destination !== 'quest' || !isStarted(choice)) {
    return '';
  }
  const quest = questOf(catalog, choice.id, choice.count);
  const progress = planned(quest, choice);
  return isStarted(progress)
    ? `${remaining(quest, inHand(progress)).finished}/${quest.rows.length}`
    : '';
}

/**
 * What Enter does in a state's palette, naming the screen it opens; undefined when no
 * palette is open or no row matches.
 */
export function enterHint(
  catalog: ItemCatalog,
  { palette, opened }: State,
): string | undefined {
  const entry = palette?.entries[palette.selected];
  if (!palette || !entry) {
    return undefined;
  }
  if (entry.kind === 'levels') {
    return `open ${levelKind(entry.page)}`;
  }
  const choice = entryChoice(catalog, opened, palette, entry);
  switch (choice.destination) {
    case 'mob':
      return 'open mob';
    case 'npc':
      return 'open NPC';
    case 'greenhouse':
      return 'open mutation';
    case 'noWay':
      return 'open item';
    case 'quest': {
      const verb = progressText(catalog, choice) ? 'resume' : 'start';
      return `${verb} quest${choice.count > 1 ? ` ×${choice.count}` : ''}`;
    }
  }
}

/** The palette box, drawn with a kit. */
export function paletteView(kit: Kit) {
  const { catalog, t, pad, fill, spread, band, hints, input } = kit;
  const { named, titled, kindOf } = kit;

  /** A family row: its name, its variant range, and the variant ←/→ has picked. */
  function familyText(
    entry: Extract<Entry, { kind: 'family' }>,
    label: string,
    isSelected: boolean,
  ): string {
    type Member = (typeof entry.members)[number];
    const word = (member: Member) =>
      member.family.kind === 'pet'
        ? rarityName(member.rarity)
        : familyVariants([member.family], catalog.levels);
    const first = entry.members[0];
    const last = entry.members.at(-1);
    const picked = entry.members[entry.selected];
    const range =
      first && last
        ? `${word(first)}${first.family.kind === 'pet' ? ' → ' : '–'}${word(last)}`
        : '';
    let pick = '';
    if (picked && isSelected) {
      pick = `   ${t.accent('◂')} ${t.title(word(picked))} ${t.accent('▸')}`;
    } else if (picked && entry.selected > 0) {
      pick = `   ${t.muted(word(picked))}`;
    }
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
    if (!open) {
      return { lines: [], selectedLine: undefined, pageSize: 0 };
    }
    const boxWidth = Math.min(76, width - 4);
    const inner = boxWidth - 2;
    const on = colours.overlay;
    const edge = (text: string) =>
      fill(t.border('│') + pad(text, inner) + t.border('│'), boxWidth, on);
    const line = (left: string, right: string) =>
      fill(t.border(left + '─'.repeat(inner) + right), boxWidth, on);
    const { query } = parseQuery(open.text);
    const enter = enterHint(catalog, state);
    const typed = open.text
      ? input(open.text, on)
      : input('', on) +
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
            ...(enter ? [['⏎', enter] as const] : []),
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
    if (!query.trim()) {
      lines.push(
        edge(
          `  ${t.subtle(state.opened.length > 0 ? 'Recent and popular quests' : 'Popular quests')}`,
        ),
      );
    }
    if (entries.length === 0) {
      lines.push(
        edge(
          `  ${t.muted('Nothing matches')} ${t.text(`"${query}"`)}${t.muted('. Try fewer letters.')}`,
        ),
      );
    }
    let selectedLine: number | undefined;
    const firstShown = Math.max(
      0,
      Math.min(selected - room + 1, entries.length - room),
    );
    /** A row's name, and what stands at its right. */
    const rowText = (entry: Entry, isSelected: boolean): [string, string] => {
      if (entry.kind === 'levels') {
        return [
          levelsView(kit).heading(entry.page),
          t.muted(levelKind(entry.page)),
        ];
      }
      const choice = entryChoice(catalog, state.opened, open, entry);
      const { id, count } = choice;
      // The namer tells apart rows that share a name; the selected row adds its id.
      const nameItem = isSelected ? titled : named;
      const name =
        entry.kind === 'item'
          ? nameItem(id)
          : familyText(entry, entry.members[0]?.family.base ?? '', isSelected);
      const noWay = entry.kind === 'item' && choice.destination === 'noWay';
      const progress = progressText(catalog, choice);
      // A typed count is the same on every row, so only the selected one shows it. One a
      // row brings of its own, from a quest opened before, always shows.
      const own = query.trim() === '' || progress !== '';
      const times =
        count > 1 && (own || isSelected)
          ? (own ? t.subtle : t.accent)(`×${number(count)} `)
          : '';
      const kind =
        times +
        (progress ? `${t.success(progress)} ` : '') +
        (noWay ? t.subtle('no way · ') : '') +
        t.muted(kindOf(id));
      return [name, kind];
    };
    entries.slice(firstShown, firstShown + room).forEach((entry, offset) => {
      const index = firstShown + offset;
      const isSelected = index === selected;
      const [name, kind] = rowText(entry, isSelected);
      if (isSelected) {
        selectedLine = lines.length;
      }
      const text = spread(
        ` ${isSelected ? t.accent('▸') : ' '} ${name}`,
        `${kind} `,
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
    if (entries.length > room) {
      lines.push(
        edge(`   ${t.subtle(`${selected + 1} of ${entries.length}`)}`),
      );
    }
    lines.push(...foot);
    return { lines, selectedLine, pageSize: room };
  }

  return { palette };
}
