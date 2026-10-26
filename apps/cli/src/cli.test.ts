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
    expect(
      grind('ways', '--json', '--snapshot', fixture, 'NO_SUCH_ITEM'),
    ).toMatchObject({ status: 1, stdout: '' });
  });

  it('reports a snapshot it cannot load in one line, without a stack trace', () => {
    const run = grind('ways', '--snapshot', `${fixture}missing`, 'TIGER;4');

    expect(run.status).toBe(1);
    expect(run.stderr).toMatch(/^grind ways: .*missing/);
    expect(run.stderr).not.toContain('    at ');
  });
});

describe('grind', () => {
  it('lists its commands and exit codes with --help', () => {
    const run = grind('--help');

    expect(run.status).toBe(0);
    expect(run.stdout).toMatch(/ways\s+Print every way to get an item/);
    expect(run.stdout).toMatch(/Exit codes:[\s\S]*0[\s\S]*1[\s\S]*2/);
  });

  it("lists a command's options and exit codes with --help", () => {
    const run = grind('ways', '--help');

    expect(run.status).toBe(0);
    expect(run.stdout).toContain('Usage: grind ways <item-id>');
    for (const option of ['--json', '--snapshot <dir>', '--help'])
      expect(run.stdout).toContain(option);
    expect(run.stdout).toContain('Exit codes:');
  });

  it('prints usage and exits 2 when run bare without a terminal', () => {
    const run = grind();

    expect(run.status).toBe(2);
    expect(run.stdout).toBe('');
    expect(run.stderr).toContain('Usage: grind <command>');
  });

  it('rejects an unknown option as a usage error', () => {
    const run = grind('ways', '--frob', 'TIGER;4');

    expect(run.status).toBe(2);
    expect(run.stderr).toMatch(/^grind ways: .*--frob/);
    expect(run.stderr).toContain('grind ways --help');
  });
});
