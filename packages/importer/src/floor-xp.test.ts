import { expect, it } from 'vitest';
import { readFloorXp } from './floor-xp.ts';

/** Reads the floors against a wiki whose Floor I page has this text, and the others no base XP. */
const read = (floorI: string) =>
  readFloorXp(async (requests) =>
    requests.map(([title = '']) => ({
      title,
      revision: 1,
      text: title.endsWith('Floor I')
        ? floorI
        : '{{Infobox/Dungeon_floor\n|base_xp=\n}}',
    })),
  );

/** Floor I's page, its infobox holding these lines. */
const page = (...lines: string[]) =>
  ['{{Infobox/Dungeon floor', ...lines, '}}', "'''Floor I''' is a floor."].join(
    '\n',
  );

const normal = (baseXp: number) => ({ floor: 1, masterMode: false, baseXp });

it("reads a floor's base XP in each mode its infobox has a tab for", async () => {
  expect(
    await read(
      page(
        '|tab = Normal Mode',
        '|base_xp=2,400',
        '',
        '|tab2 = Master Mode',
        '|base_xp2 = 10k',
      ),
    ),
  ).toEqual([normal(2400), { floor: 1, masterMode: true, baseXp: 10_000 }]);
  // Without tabs it is the normal floor. The history says what an update changed, not what is.
  expect(
    await read(
      `${page('|base_xp=80')}\n{{History|2021|-5k base Catacombs XP from Master Floor I (from 75k to 70k).}}`,
    ),
  ).toEqual([normal(80)]);
});

it('reads past links and templates that a field holds whole', async () => {
  expect(
    await read(
      page(
        "|boss=[[The Professor|'''{{red|MASTER}}''' The Professor]]",
        '|reqs={{Example|tab=Master Mode}}<br><small>(solo)</small>',
        '|base_xp=80',
      ),
    ),
  ).toEqual([normal(80)]);
});

it.each([
  ['no infobox', '|base_xp=80'],
  ['a value in other words', page('|base_xp=about 80')],
  ['a value past its thousands', page('|base_xp=1.2345k')],
  ['a value past the safe integers', page('|base_xp=9007199254740993')],
  ['a value that goes on to the next line', page('|base_xp=80', 'or 100')],
  ['a value on the next line', page('|base_xp=', '80')],
  ['a tab name after a space', page(' |tab=Master Mode', '|base_xp=80')],
  [
    'a tab name that shares its line',
    page('|name=Example |tab=Master Mode', '|base_xp=80'),
  ],
  [
    'a tab name behind a comment',
    page('|name=Example |<!--mode-->tab=Master Mode', '|base_xp=80'),
  ],
  [
    'a tab name in brackets that are no link',
    page('|name=[{{red|}}[Example|tab=Master Mode]]', '|base_xp=80'),
  ],
  [
    'a tab name in a link the page itself lacks',
    page(
      '|name=Example<includeonly>[[</includeonly>|tab=Master Mode<includeonly>]]</includeonly>',
      '|base_xp=80',
    ),
  ],
  [
    'a value the page itself lacks',
    page('|name=Example<includeonly>', '|base_xp=80', '|size=</includeonly>'),
  ],
  [
    'an infobox inside a template',
    `{{#if:1|No XP|\n${page('|base_xp=80')}\n}}`,
  ],
  ['a second field on a line', page('|name=Example|size=Tiny', '|base_xp=80')],
  [
    'a value in a comment',
    page('|name=Example<!--', '|base_xp=80', '|size=Tiny-->'),
  ],
  [
    'a value in unread markup',
    page('|name=<nowiki>', '|base_xp=80', '|size=</nowiki>'),
  ],
  [
    'a value of another template',
    page('|name={{Example', '|base_xp=80', '}}', '|size=Tiny'),
  ],
  ['an infobox in a comment', `<!--\n${page('|base_xp=80')}\n-->`],
  ['a field given twice', page('|base_xp=80', '|base_xp=90')],
  ['a field that shares its line', page('|floor=1|base_xp=80')],
  ['a third mode', page('|base_xp=80', '|tab3 = Hard', '|base_xp3 = 90')],
  ['a second tab of another mode', page('|tab2 = Hard', '|base_xp2 = 90')],
  ['a first tab of another mode', page('|tab = Master Mode', '|base_xp = 90')],
])('fails on %s', async (_, text) => {
  await expect(read(text)).rejects.toThrow('The Catacombs - Floor I ');
});
