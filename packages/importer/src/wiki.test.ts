import { describe, expect, it, vi } from 'vitest';
import type { FetchJson } from './minecraft/download.ts';
import { wikiReader } from './wiki.ts';

/** The page's newest revision, or an older one, as the fake wiki holds it. */
type Held = { title: string; revision: number; text: string | undefined };

/** A fake wiki of these pages, which answers as the real one does and notes each request. */
function fakeWiki(
  pages: readonly Held[],
  redirects: Readonly<Record<string, string>> = {},
) {
  const requests: URLSearchParams[] = [];
  const read: FetchJson = async (url) => {
    const { searchParams } = new URL(url);
    requests.push(searchParams);
    const revisions = searchParams.get('revids')?.split('|');
    const titles = searchParams.get('titles')?.split('|') ?? [];
    const found = pages.filter(({ title, revision }) =>
      revisions
        ? revisions.includes(String(revision))
        : titles.some((each) => (redirects[each] ?? each) === title),
    );
    return {
      query: {
        redirects: Object.entries(redirects)
          .filter(([from]) => titles.includes(from))
          .map(([from, to]) => ({ from, to })),
        pages: found.map(({ title, revision, text }) => ({
          title,
          revisions: [
            {
              revid: revision,
              slots: { main: text === undefined ? {} : { content: text } },
            },
          ],
        })),
      },
    };
  };
  return { read, requests };
}

const looting = { title: 'Looting', revision: 5, text: 'Looting text' };

describe('wikiReader', () => {
  it('reads the first title that exists, following a redirect, under the title asked for', async () => {
    const wiki = fakeWiki([looting], { 'Loot Bonus': 'Looting' });
    await expect(
      wikiReader(
        undefined,
        wiki.read,
      )([['Looting (Enchantment)', 'Looting'], ['Loot Bonus']]),
    ).resolves.toEqual([looting, { ...looting, title: 'Loot Bonus' }]);
  });

  it('asks for at most 50 pages at a time', async () => {
    const pages = Array.from({ length: 51 }, (_, index) => ({
      title: `Page ${index}`,
      revision: index + 1,
      text: 'Text',
    }));
    const wiki = fakeWiki(pages);
    const requests = pages.map(({ title }) => [title]);
    await expect(wikiReader(undefined, wiki.read)(requests)).resolves.toEqual(
      pages,
    );
    expect(
      wiki.requests.map((each) => each.get('titles')?.split('|').length),
    ).toEqual([50, 1]);
  });

  it('reads a recorded page at its revision, and says which it had to read at their newest', async () => {
    const old = { ...looting, revision: 3, text: 'Older text' };
    const added = { title: 'Luck', revision: 9, text: 'Luck text' };
    const wiki = fakeWiki([looting, old, added]);
    const report = vi.fn<(message: string) => void>();
    const reader = wikiReader({ Looting: 3 }, wiki.read, report);

    await expect(
      reader([['Looting (Enchantment)', 'Looting']]),
    ).resolves.toEqual([old]);
    expect(report).not.toHaveBeenCalled();

    await expect(reader([['Looting'], ['Luck']])).resolves.toEqual([
      old,
      added,
    ]);
    expect(report).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/newest: Luck\.$/),
    );
  });

  it('fails on a page or revision the wiki lacks, a page without text, and part of an answer', async () => {
    const wiki = fakeWiki([
      looting,
      { title: 'Hidden', revision: 6, text: undefined },
    ]);
    await expect(
      wikiReader(undefined, wiki.read)([['Loot', 'Loots']]),
    ).rejects.toThrow('no page called Loot or Loots');
    await expect(
      wikiReader({ Looting: 4 }, wiki.read)([['Looting']]),
    ).rejects.toThrow('no longer serves revision 4 of Looting');
    await expect(
      wikiReader(undefined, wiki.read)([['Hidden']]),
    ).rejects.toThrow('no text for Hidden at revision 6');
    await expect(
      wikiReader(undefined, async () => ({ continue: {}, query: {} }))([
        ['Looting'],
      ]),
    ).rejects.toThrow('only part');
  });
});
