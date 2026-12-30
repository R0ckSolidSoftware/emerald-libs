// The Hypixel SkyBlock Wiki, which its community edits: the reader of its pages, each
// pinned by revision, and the notice that travels with what the import takes from it.
import { Type } from 'typebox';
import { Value } from 'typebox/value';
import type { Meta } from '@r0cksolid/emerald-core';
import { misfit } from './checked.ts';
import { fetchJson, parseJson, sha1Of } from './minecraft/download.ts';
import type { FetchBytes, FetchJson } from './minecraft/download.ts';

const WIKI = 'https://hypixelskyblock.minecraft.wiki';

/** The wiki asks clients to name themselves; this names the kind of tool and no one. */
const HEADERS = { 'User-Agent': 'skyblock-item-import/1.0' };

/** The most titles or revisions the wiki answers in one request. */
const BATCH = 50;

/**
 * The notice beside the snapshot. The wiki serves none as a file, so this states its
 * licence as the licence asks: who made the work, under which terms, and what was changed.
 */
export const WIKI_NOTICE = `Hypixel SkyBlock Wiki
${WIKI}

Parts of snapshot.json are adapted from pages of the Hypixel SkyBlock Wiki, written by
its contributors, and are licensed under the Creative Commons
Attribution-NonCommercial-ShareAlike 3.0 Unported licence (CC BY-NC-SA 3.0):
https://creativecommons.org/licenses/by-nc-sa/3.0/

The parts are:

- the recipes of kind "anvil", from each enchantment's page, which says up to which level
  its books combine;
- the recipes of kind "brew", from Module:Potion/Data, the brewing rule of
  Module:Potion and the page Awkward Potion;
- the records under "chestLoot", from the loot pages of the Catacombs' floors
  and Kuudra/Loot;
- the records under "floorXp", from the pages of the Catacombs' floors;
- the "health" of the mob variants, from the tables mob_variants and mob_stats, in which
  the wiki stores what each mob's page says.

They were changed: the pages' text was read into records and joined to item ids.
snapshot.meta.json records the revision of each page under "wiki", and
${WIKI}/w/Special:PermanentLink/<revision> shows
that revision and, in its history, its authors. For the tables it records the wiki's
newest revision when they were read; the history of a mob's page names its authors.

The wiki's contributors do not endorse this package.
`;

/** One page of the wiki, at one revision. */
export type WikiPage = {
  /** The title it was asked for, by which the meta records it. */
  readonly title: string;
  readonly revision: number;
  /** Its wikitext. */
  readonly text: string;
};

/**
 * Reads pages of the wiki, one per request, in the order asked. A request lists the titles
 * the page may have, and the first that exists wins.
 */
export type WikiReader = (
  requests: readonly (readonly string[])[],
) => Promise<readonly WikiPage[]>;

/** A title the wiki reads as another: spelled its own way, or redirected. */
const RenamesSchema = Type.Optional(
  Type.Array(Type.Object({ from: Type.String(), to: Type.String() })),
);

/** The part of the wiki's answer the reader uses. A revision it hides has no content. */
const AnswerSchema = Type.Object({
  continue: Type.Optional(Type.Unknown()),
  query: Type.Object({
    normalized: RenamesSchema,
    redirects: RenamesSchema,
    pages: Type.Optional(
      Type.Array(
        Type.Object({
          title: Type.String(),
          revisions: Type.Optional(
            Type.Array(
              Type.Object({
                revid: Type.Integer({ minimum: 1 }),
                slots: Type.Object({
                  main: Type.Object({
                    content: Type.Optional(Type.String()),
                  }),
                }),
              }),
            ),
          ),
        }),
      ),
    ),
  }),
});

/** A page's content, whatever title it was asked for. */
type Revision = Omit<WikiPage, 'title'>;

/**
 * Asks the wiki for the pages a list of titles or revision ids names, a batch at a time.
 *
 * @returns Each batch's answer.
 * @throws Error when an answer has another shape, such as an error's, or isn't whole.
 */
async function ask(
  read: FetchJson,
  by: 'titles' | 'revids',
  values: readonly (string | number)[],
) {
  const answers = [];
  for (let start = 0; start < values.length; start += BATCH) {
    const parameters = new URLSearchParams({
      action: 'query',
      format: 'json',
      formatversion: '2',
      prop: 'revisions',
      rvprop: 'ids|content',
      rvslots: 'main',
      ...(by === 'titles' && { redirects: '1' }),
      [by]: values.slice(start, start + BATCH).join('|'),
    });
    const answer = await read(`${WIKI}/api.php?${parameters}`, HEADERS);
    if (!Value.Check(AnswerSchema, answer)) {
      throw new Error(misfit(AnswerSchema, answer, "The wiki's answer"));
    }
    if (answer.continue !== undefined) {
      throw new Error('The wiki answered only part of a request for pages.');
    }
    answers.push(answer.query);
  }
  return answers;
}

/** The revisions some answers hold, each with its page's own title. */
const revisionsIn = (answers: Awaited<ReturnType<typeof ask>>): WikiPage[] =>
  answers.flatMap(({ pages = [] }) =>
    pages.flatMap(({ title, revisions = [] }) =>
      revisions.map(({ revid, slots }) => {
        const text = slots.main.content;
        if (!text) {
          throw new Error(
            `The wiki gives no text for ${title} at revision ${revid}.`,
          );
        }
        return { title, revision: revid, text };
      }),
    ),
  );

/** The pages at these revisions, by revision. */
async function atRevisions(read: FetchJson, revisions: readonly number[]) {
  const pages = revisionsIn(await ask(read, 'revids', revisions));
  return new Map<number, Revision>(pages.map((page) => [page.revision, page]));
}

/** The newest revision of each of these titles that has a page, by the title asked for. */
async function atNewest(read: FetchJson, titles: readonly string[]) {
  const answers = await ask(read, 'titles', titles);
  const pages = new Map(revisionsIn(answers).map((page) => [page.title, page]));
  // The wiki spells a title its own way first, then follows the redirect of that.
  const follow = (list: 'normalized' | 'redirects') => {
    const renames = new Map(
      answers.flatMap((answer) =>
        (answer[list] ?? []).map(({ from, to }) => [from, to]),
      ),
    );
    return (title: string) => renames.get(title) ?? title;
  };
  const [spelled, redirected] = [follow('normalized'), follow('redirects')];
  return new Map<string, Revision>(
    titles.flatMap((title) => {
      const page = pages.get(redirected(spelled(title)));
      return page ? [[title, page]] : [];
    }),
  );
}

/**
 * Binds a reader to the revisions a meta records. A page recorded under one of its
 * request's titles is read at that revision, whatever was edited, moved or redirected
 * since. Any other page is read at its newest revision: every page for a refresh, and for
 * a recorded import those that an importer change added.
 *
 * @param recorded - The recorded revisions by title, for a recorded import.
 * @param read - Fetches the wiki's answers, one batch at a time.
 * @param report - Told which pages a recorded import read at their newest revision.
 * @returns The reader. It throws an Error naming a page the wiki doesn't have, a page
 * without text or a revision it no longer serves, or for an answer that isn't whole.
 */
export function wikiReader(
  recorded: Meta['wiki']['pages'] | undefined,
  read: FetchJson = fetchJson,
  report: (message: string) => void = console.log,
): WikiReader {
  const pins = new Map(Object.entries(recorded ?? {}));
  const pinOf = (titles: readonly string[]) =>
    titles.find((title) => pins.has(title));
  return async (requests) => {
    const unpinned = requests.filter((titles) => pinOf(titles) === undefined);
    const old = await atRevisions(read, [
      ...new Set(
        requests.flatMap((titles) => pins.get(pinOf(titles) ?? '') ?? []),
      ),
    ]);
    const newest = await atNewest(read, [...new Set(unpinned.flat())]);
    const pages = requests.map((titles) => {
      const pin = pinOf(titles);
      const title = pin ?? titles.find((each) => newest.has(each)) ?? '';
      const revision = pins.get(title);
      const page =
        revision === undefined ? newest.get(title) : old.get(revision);
      if (!page) {
        throw new Error(
          revision === undefined
            ? `The wiki has no page called ${titles.join(' or ')}.`
            : `The wiki no longer serves revision ${revision} of ${title}.`,
        );
      }
      return { title, revision: page.revision, text: page.text };
    });
    const added = pages.filter(({ title }) => !pins.has(title));
    if (recorded && added.length > 0) {
      report(
        `The meta records no revision for these wiki pages, so they were read at their newest: ${added.map(({ title }) => title).join(', ')}.`,
      );
    }
    return pages;
  };
}

/** The most rows a request for a table asks for; the wiki gives 500 unless asked for more. */
const ROWS = 5000;

/** The part of an answer about a table the reader uses. An error's answer has no rows. */
const TableSchema = Type.Object({ bucket: Type.Array(Type.Unknown()) });

/** Asks the wiki for JSON, as bytes, so its SHA-1 is of the body as served. */
const askBytes = (read: FetchBytes, parameters: Record<string, string>) =>
  read(
    `${WIKI}/api.php?${new URLSearchParams({ format: 'json', ...parameters })}`,
    HEADERS,
  );

/**
 * Reads some fields of every row of a table in the wiki's Bucket, the store its templates
 * write to. Bucket serves only a table's current state, so its SHA-1 is its only pin.
 *
 * @param read - Fetches the wiki's answers.
 * @param table - The table's name.
 * @param fields - The fields to read.
 * @returns The rows, and the SHA-1 of the bodies that held them, one after another.
 * @throws Error when an answer has another shape, such as an error's.
 */
export async function readTable(
  read: FetchBytes,
  table: string,
  fields: readonly string[],
): Promise<{ rows: readonly unknown[]; sha1: string }> {
  const rows: unknown[] = [];
  const bodies: Uint8Array[] = [];
  const select = fields.map((field) => `'${field}'`).join(',');
  for (;;) {
    const body = await askBytes(read, {
      action: 'bucket',
      query: `bucket('${table}').select(${select}).limit(${ROWS}).offset(${rows.length}).run()`,
    });
    const answer = parseJson(body);
    if (!Value.Check(TableSchema, answer)) {
      throw new Error(
        misfit(TableSchema, answer, `The wiki's answer about ${table}`),
      );
    }
    // A short answer is not taken for the last, since the wiki may cap a request lower.
    if (answer.bucket.length === 0) {
      return { rows, sha1: sha1Of(Buffer.concat(bodies)) };
    }
    rows.push(...answer.bucket);
    bodies.push(body);
  }
}

const RecentChangesSchema = Type.Object({
  query: Type.Object({
    recentchanges: Type.Tuple([
      Type.Object({ revid: Type.Integer({ minimum: 1 }) }),
    ]),
  }),
});

/**
 * The id of the wiki's newest revision of any page.
 *
 * @throws Error when the wiki names none.
 */
export async function newestRevision(read: FetchBytes): Promise<number> {
  const answer = parseJson(
    await askBytes(read, {
      action: 'query',
      list: 'recentchanges',
      rctype: 'edit|new',
      rcprop: 'ids',
      rclimit: '1',
    }),
  );
  if (!Value.Check(RecentChangesSchema, answer)) {
    throw new Error(
      misfit(RecentChangesSchema, answer, "The wiki's newest change"),
    );
  }
  return answer.query.recentchanges[0].revid;
}

/**
 * The title of the page a link leads to, spelled as the wiki does: spaces for underscores,
 * and a capital first letter. `undefined` for a link to another site.
 */
export function pageTitleOf(link: string): string | undefined {
  const path = `${WIKI}/w/`;
  if (!link.startsWith(path)) {
    return undefined;
  }
  const [title = ''] = link.slice(path.length).split('#');
  const spelled = decodeURIComponent(title).replaceAll('_', ' ').trim();
  return spelled.charAt(0).toUpperCase() + spelled.slice(1);
}
