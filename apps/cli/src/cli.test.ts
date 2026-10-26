import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { itemWays } from '@grind/core';
import { loadItemCatalog } from '@grind/core/loader';
import { describe, expect, it } from 'vitest';

const main = fileURLToPath(new URL('./main.ts', import.meta.url));
const fixture = fileURLToPath(
  new URL('../../../packages/core/testing/snapshot/', import.meta.url),
);

/** Runs the real `grind` command as a process, as a user would. */
const grind = (...args: string[]) =>
  spawnSync(process.execPath, [main, ...args], { encoding: 'utf8' });

describe('grind ways', () => {
  it('prints the query answer exactly with --json', async () => {
    const catalog = await loadItemCatalog(fixture, null);
    const run = grind(
      'ways',
      '--json',
      '--snapshot',
      fixture,
      'REFINED_DIAMOND',
    );

    expect(run.status).toBe(0);
    expect(JSON.parse(run.stdout)).toEqual(
      itemWays(catalog, 'REFINED_DIAMOND'),
    );
  });

  it('names each group and station with its ways and their tags', () => {
    const run = grind('ways', '--snapshot', fixture, 'TIGER;4');

    expect(run.status).toBe(0);
    expect(run.stdout).toContain('Buy › NPC shops and trades');
    expect(run.stdout).toContain('Make › Kat');
    expect(run.stdout).toMatch(/TIGER;3.*\[upgrade\]/);
  });

  it('names an unknown id and exits with code 1', () => {
    const run = grind('ways', '--snapshot', fixture, 'NO_SUCH_ITEM');

    expect(run.status).toBe(1);
    expect(run.stderr).toContain('NO_SUCH_ITEM');
  });

  it('reports a snapshot it cannot load in one line, without a stack trace', () => {
    const run = grind('ways', '--snapshot', `${fixture}missing`, 'TIGER;4');

    expect(run.status).toBe(1);
    expect(run.stderr).toMatch(/^grind ways: .*missing/);
    expect(run.stderr).not.toContain('    at ');
  });
});
