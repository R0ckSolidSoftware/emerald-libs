import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { cpus, platform, release, totalmem } from 'node:os';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { Type } from 'typebox';
import { Value } from 'typebox/value';
import type { SearchRow } from '../search-schema.ts';
import { loadItemCatalog } from '../loader.ts';
import { percentile } from './percentile.ts';

const dataDirectory = fileURLToPath(new URL('../../data/', import.meta.url));

/** Results per page, matching the web app's search page. */
const PAGE_SIZE = 25;
/** Untimed calls per case before sampling, so the JIT has settled. */
const WARMUPS = 10;
/** Timed calls per case. */
const SAMPLES = 50;

/** One search the benchmark times: a query and the page of results it asks for. */
type Case = {
  readonly label: string;
  readonly query: string;
  readonly offset: number;
  /** Set only on a case meant to find nothing; any other empty page stops the run. */
  readonly empty?: true;
};

/**
 * The fixed workload. Labels key the results, so renaming one breaks comparison with
 * older reports; add new cases rather than editing old ones.
 */
const WORKLOAD: readonly Case[] = [
  { label: 'exact name: hyperion', query: 'hyperion', offset: 0 },
  { label: 'common word: enchanted, page 1', query: 'enchanted', offset: 0 },
  { label: 'common word: enchanted, page 2', query: 'enchanted', offset: 25 },
  { label: 'common word: enchanted, page 5', query: 'enchanted', offset: 100 },
  // The last page while the snapshot has 337 rows, with enchanted books grouped by
  // enchantment. A re-import that drops below 326 rows leaves this page empty, which
  // stops the run.
  {
    label: 'common word: enchanted, last page',
    query: 'enchanted',
    offset: 325,
  },
  { label: 'common word: minion, page 1', query: 'minion', offset: 0 },
  { label: 'common word: minion, page 2', query: 'minion', offset: 25 },
  { label: 'typo: hyperoin', query: 'hyperoin', offset: 0 },
  { label: 'short typo: withr', query: 'withr', offset: 0 },
  { label: 'acronym: aote', query: 'aote', offset: 0 },
  { label: 'short word in long names: gummy', query: 'gummy', offset: 0 },
  {
    label: 'long name: perma-jelled gummy polar bear',
    query: 'perma-jelled garlic-flavored re-heated gummy polar bear',
    offset: 0,
  },
  { label: 'no match: zzqqxx', query: 'zzqqxx', offset: 0, empty: true },
  // A variant word ranks the query twice: as typed, and without the word.
  { label: 'variant word: leg bee', query: 'leg bee', offset: 0 },
  { label: 'variant word: mithril 3', query: 'mithril 3', offset: 0 },
  // Hyphens read as spaces, so this finds "Aspect of the End" by its name and its id.
  {
    label: 'separators: aspect-of-the-end',
    query: 'aspect-of-the-end',
    offset: 0,
  },
];

/** The part of a saved report that `--compare` reads: row identities in order, by case label. */
const ResultsSchema = Type.Object({
  results: Type.Record(Type.String(), Type.Array(Type.String())),
});

/**
 * Runs a git command in the working tree.
 *
 * @returns Its trimmed output, or null when git is unavailable.
 */
function git(...args: string[]): string | null {
  try {
    return execFileSync('git', args, { encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
}

/** Bytes in MiB, to one decimal place. */
const mib = (bytes: number) => Math.round((bytes / 2 ** 20) * 10) / 10;

/** Heap and resident memory after a forced collection, in MiB. */
function settledMemory(gc: () => void) {
  gc();
  const { heapUsed, rss } = process.memoryUsage();
  return { heapUsedMiB: mib(heapUsed), rssMiB: mib(rss) };
}

/**
 * Names a result row for comparison: an item by its id, a family by its key and the ids
 * of its members in order, such as `pet:BEE[BEE;0,BEE;4]`.
 */
function rowIdentity(row: SearchRow): string {
  return row.kind === 'item'
    ? row.item.id
    : `${row.key}[${row.members.map(({ id }) => id).join(',')}]`;
}

/** Rounds milliseconds to microsecond precision for the report. */
const ms = (value: number) => Math.round(value * 1000) / 1000;

/**
 * Prints the cases whose result ids differ from a saved report's.
 *
 * @returns Whether every case present in both reports has the same ids in the same order.
 */
async function compareResults(
  path: string,
  results: Record<string, string[]>,
): Promise<boolean> {
  const saved: unknown = JSON.parse(await readFile(path, 'utf8'));
  if (!Value.Check(ResultsSchema, saved)) {
    throw new Error(`${path} is not a search benchmark report.`);
  }
  let same = true;
  for (const label of Object.keys(saved.results)) {
    if (!(label in results)) {
      console.log(`  ${label}: not in this run`);
    }
  }
  for (const [label, ids] of Object.entries(results)) {
    const before = saved.results[label];
    if (before === undefined) {
      console.log(`  ${label}: not in ${path}`);
      continue;
    }
    const rank = ids.findIndex((id, index) => id !== before[index]);
    if (rank === -1 && ids.length === before.length) {
      continue;
    }
    same = false;
    const at = rank === -1 ? Math.min(ids.length, before.length) : rank;
    console.log(
      `  ${label}: differs from rank ${at + 1} (${before[at] ?? 'nothing'} before, ${ids[at] ?? 'nothing'} now)`,
    );
  }
  return same;
}

/**
 * Times search over the committed snapshot and prints a summary. Reads the snapshot and
 * never writes it. See docs/DEVELOPMENT.md for flags and how to compare runs.
 */
async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { out: { type: 'string' }, compare: { type: 'string' } },
  });
  // Memory readings are only comparable after a forced collection.
  if (typeof globalThis.gc !== 'function') {
    throw new Error('Run with node --expose-gc; `pnpm bench:search` does.');
  }
  const gc = globalThis.gc;

  const beforeLoad = settledMemory(gc);
  const loadStart = performance.now();
  // Search reads no images, so the snapshot loads without icons and needs no
  // `pnpm textures` run first.
  const data = await loadItemCatalog(dataDirectory, null);
  const loadMs = performance.now() - loadStart;
  const afterLoad = settledMemory(gc);

  const measured = WORKLOAD.map(({ label, query, offset, empty }) => {
    const run = () => data.search(query, PAGE_SIZE, offset);
    Array.from({ length: WARMUPS }, run);
    const samples = Array.from({ length: SAMPLES }, () => {
      const start = performance.now();
      run();
      return performance.now() - start;
    });
    const timing = {
      label,
      query,
      offset,
      medianMs: ms(percentile(samples, 50)),
      p95Ms: ms(percentile(samples, 95)),
      minMs: ms(Math.min(...samples)),
      maxMs: ms(Math.max(...samples)),
    };
    const ids = run().rows.map(rowIdentity);
    if ((ids.length === 0) !== (empty === true)) {
      throw new Error(
        `"${label}" found ${ids.length} results; update the workload to match the snapshot.`,
      );
    }
    return { timing, ids };
  });
  const timings = measured.map(({ timing }) => timing);
  const results = Object.fromEntries(
    measured.map(({ timing, ids }) => [timing.label, ids]),
  );
  const status = git('status', '--porcelain');

  const cpu = cpus()[0]?.model.trim() ?? 'unknown';
  const report = {
    recordedAt: new Date().toISOString(),
    environment: {
      commit: git('rev-parse', 'HEAD'),
      dirty: status === null ? null : status !== '',
      snapshot: {
        neuRevision: data.meta.neuRevision,
        importedAt: data.meta.importedAt,
        items: data.meta.counts.items,
      },
      node: process.version,
      machine: `${cpu}, ${cpus().length} threads, ${Math.round(totalmem() / 2 ** 30)} GiB, ${platform()} ${release()}`,
    },
    method: {
      pageSize: PAGE_SIZE,
      warmups: WARMUPS,
      samples: SAMPLES,
      percentiles: 'nearest rank, no interpolation',
      ranking:
        'Elapsed time of one synchronous, in-process ItemCatalog.search call per sample, measured with performance.now(), so it is ranking CPU plus any preemption. No HTTP, validation, module lock, or browser debounce.',
      startup:
        'One loadItemCatalog call in this process without generated images: file reads, JSON parse, and indexing.',
      memory:
        'process.memoryUsage() after a forced garbage collection, before and after loading.',
    },
    startup: { loadMs: ms(loadMs) },
    memory: {
      beforeLoad,
      afterLoad,
      heapGrowthMiB:
        Math.round((afterLoad.heapUsedMiB - beforeLoad.heapUsedMiB) * 10) / 10,
    },
    ranking: timings,
    results,
  };

  const { environment } = report;
  console.log(
    `Commit ${environment.commit ?? 'unknown'}${environment.dirty ? ' (dirty)' : ''}, NEU ${environment.snapshot.neuRevision}, Node ${environment.node}`,
  );
  console.log(environment.machine);
  console.log(
    `Startup: snapshot loaded in ${report.startup.loadMs} ms; heap ${beforeLoad.heapUsedMiB} → ${afterLoad.heapUsedMiB} MiB, RSS ${beforeLoad.rssMiB} → ${afterLoad.rssMiB} MiB`,
  );
  console.log(
    `Ranking CPU, ${WARMUPS} warmups and ${SAMPLES} samples per case (nearest-rank percentiles):`,
  );
  console.table(
    timings.map(({ label, medianMs, p95Ms }) => ({
      case: label,
      'median ms': medianMs,
      'p95 ms': p95Ms,
      results: results[label]?.length,
    })),
  );

  if (values.out !== undefined) {
    await writeFile(values.out, `${JSON.stringify(report, null, 2)}\n`);
    console.log(`Report written to ${values.out}`);
  }
  if (values.compare !== undefined) {
    console.log(`Result order compared with ${values.compare}:`);
    const same = await compareResults(values.compare, results);
    console.log(same ? '  identical' : '  differences above');
    if (!same) {
      process.exitCode = 1;
    }
  }
}

await main();
