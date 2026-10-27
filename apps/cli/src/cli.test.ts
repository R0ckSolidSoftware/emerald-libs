import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { itemWays } from '@grind/core';
import { loadItemCatalog } from '@grind/core/loader';
import { describe, expect, it } from 'vitest';

const main = fileURLToPath(new URL('./main.ts', import.meta.url));
const fixture = fileURLToPath(
  new URL('../../../packages/core/testing/snapshot/', import.meta.url),
);

// The colour switches come from each test, never from the machine running the suite.
const { FORCE_COLOR: _force, NO_COLOR: _none, ...env } = process.env;

/** Runs the real `grind` command as a process, as a user would. */
const grind = (...args: string[]) =>
  spawnSync(process.execPath, [main, ...args], { encoding: 'utf8', env });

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

  it('colours text only where colour can show', () => {
    const escape = String.fromCharCode(27);
    const piped = grind('ways', '--snapshot', fixture, 'TIGER;4');
    expect(piped.stdout).not.toContain(escape);

    // FORCE_COLOR stands in for a terminal, as Node's styleText honours it.
    const coloured = spawnSync(
      process.execPath,
      [main, 'ways', '--snapshot', fixture, 'TIGER;4'],
      { encoding: 'utf8', env: { ...env, FORCE_COLOR: '1' } },
    );
    expect(coloured.stdout).toContain(escape);
    // JSON is never styled, even where colour could show.
    const json = spawnSync(
      process.execPath,
      [main, 'ways', '--json', '--snapshot', fixture, 'TIGER;4'],
      { encoding: 'utf8', env: { ...env, FORCE_COLOR: '1' } },
    );
    expect(json.stdout).not.toContain(escape);
    // The words are the same, only styled.
    expect(
      coloured.stdout.replaceAll(new RegExp(`${escape}\\[[0-9;]*m`, 'g'), ''),
    ).toBe(piped.stdout);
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

describe('grind search', () => {
  it('prints the search page exactly with --json', async () => {
    const catalog = await loadItemCatalog(fixture, null);
    const run = grind('search', '--json', '--snapshot', fixture, 'diamond');

    expect(run.status).toBe(0);
    expect(JSON.parse(run.stdout)).toEqual(catalog.search('diamond', 25, 0));
    expect(
      JSON.parse(
        grind(
          'search',
          '--json',
          '--limit',
          '1',
          '--offset',
          '1',
          '--snapshot',
          fixture,
          'diamond',
        ).stdout,
      ),
    ).toEqual(catalog.search('diamond', 1, 1));
  });

  it("prints a family row's members, each by an id grind ways takes", () => {
    const run = grind('search', '--snapshot', fixture, 'tiger');

    expect(run.status).toBe(0);
    expect(run.stdout).toMatch(/^Tiger\b.*pet/m);
    for (const tier of [0, 1, 2, 3, 4])
      expect(run.stdout).toMatch(new RegExp(`^ +.*TIGER;${tier}  Tiger`, 'm'));
  });

  it('joins several words into one query, marking the member it names', () => {
    expect(
      grind('search', '--snapshot', fixture, 'refined', 'diamond').stdout,
    ).toMatch(/^REFINED_DIAMOND  Refined Diamond/m);
    expect(
      grind('search', '--snapshot', fixture, 'leg', 'tiger').stdout,
    ).toMatch(/^> TIGER;4/m);
  });

  it('says which offset shows the rows after a full page', () => {
    const run = grind(
      'search',
      '--limit',
      '1',
      '--snapshot',
      fixture,
      'diamond',
    );

    expect(run.stdout.trimEnd().split('\n')).toHaveLength(2);
    expect(run.stdout).toMatch(/^more: --offset 1$/m);
  });

  it('prints nothing for no matches and exits 0', () => {
    const run = grind('search', '--snapshot', fixture, 'zzqqxx');

    expect(run.status).toBe(0);
    expect(run.stdout).toBe('');
  });

  it('rejects a bad --limit before loading anything', () => {
    // Too many digits to hold exactly is as bad as no digits.
    for (const limit of ['abc', '9'.repeat(20)]) {
      const run = grind(
        'search',
        '--limit',
        limit,
        '--snapshot',
        `${fixture}missing`,
        'tiger',
      );

      expect(run.status).toBe(2);
      expect(run.stderr).toMatch(/^grind search: --limit/);
    }
    expect(grind('search', '--help').stdout).toMatch(
      /--limit <n>.*default: 25/,
    );
  });
});
