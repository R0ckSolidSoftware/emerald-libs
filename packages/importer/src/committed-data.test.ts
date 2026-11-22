import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { Value } from 'typebox/value';
import { SnapshotSchema, itemDetails } from '@r0cksolid/emerald-core';
import { ICON_MANIFEST_FILE } from './manifest.ts';
import { checkImportRecords } from './write-import.ts';

const dataDirectory = new URL('../../core/data/', import.meta.url);

/** Parses one committed data file. */
async function readData(file: string): Promise<unknown> {
  return JSON.parse(await readFile(new URL(file, dataDirectory), 'utf8'));
}

it('keeps the committed snapshot, meta and icon manifest in agreement', async () => {
  const [snapshot, meta, iconManifest] = await Promise.all(
    ['snapshot.json', 'snapshot.meta.json', ICON_MANIFEST_FILE].map(readData),
  );
  expect(() =>
    checkImportRecords({ snapshot, meta, iconManifest }),
  ).not.toThrow();
});

it('holds every stat the committed lore reads in the stat table', async () => {
  const snapshot = await readData('snapshot.json');
  if (!Value.Check(SnapshotSchema, snapshot))
    throw new Error('The committed snapshot does not fit its schema.');
  const { items, stats } = snapshot;
  const labels = new Set(
    items.flatMap((item) => {
      const details = itemDetails(item, stats);
      return [
        ...details.stats,
        ...details.blocks.flatMap((block) =>
          block.kind === 'stats' ? block.stats : [],
        ),
      ].map(({ label }) => label);
    }),
  );
  expect([...labels].filter((label) => !Object.hasOwn(stats, label))).toEqual(
    [],
  );
});
