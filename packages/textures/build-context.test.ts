import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { posix } from 'node:path';
import { test } from 'node:test';

// The root Dockerfile's dependency stage runs `pnpm install --frozen-lockfile`, which fails
// when the lockfile records a workspace project whose manifest the stage didn't copy. Nothing
// in CI runs that build, so this checks the three files agree without Docker.

const root = new URL('../../', import.meta.url);
const read = (file: string) => readFile(new URL(file, root), 'utf8');

/**
 * The workspace projects the lockfile records, without the root (`.`). pnpm writes two YAML
 * documents, one for config dependencies, and each has an `importers` section.
 */
function lockfileProjects(lockfile: string): string[] {
  const sections = [...lockfile.matchAll(/^importers:\n((?: .*\n|\n)*)/gm)];
  const projects = sections.flatMap(([, section]) =>
    [...section!.matchAll(/^ {2}(\S[^:]*):$/gm)].map(([, project]) => project!),
  );
  return [...new Set(projects)].filter((project) => project !== '.');
}

/** Every source path a COPY in the named stage copies from the build context. */
function stageCopies(dockerfile: string, stage: string): string[] {
  const stages = dockerfile.split(/^(?=FROM )/m);
  const body = stages.find((text) =>
    new RegExp(`^FROM .* AS ${stage}$`, 'm').test(text),
  );
  assert(body, `The Dockerfile has no ${stage} stage.`);
  return [...body.matchAll(/^COPY (.+)$/gm)].flatMap(([, args]) => {
    const words = args!.split(/\s+/).filter((word) => !word.startsWith('--'));
    return words.slice(0, -1);
  });
}

/** Whether `.dockerignore` keeps a path out: the last pattern matching it or a parent wins. */
function dockerIgnores(dockerignore: string, path: string): boolean {
  const parts = path.split('/');
  const candidates = parts.map((_, end) => parts.slice(0, end + 1).join('/'));
  let ignored = false;
  for (const line of dockerignore.split('\n').map((text) => text.trim())) {
    if (line === '' || line.startsWith('#')) continue;
    const negated = line.startsWith('!');
    const pattern = negated ? line.slice(1) : line;
    if (candidates.some((candidate) => posix.matchesGlob(candidate, pattern)))
      ignored = !negated;
  }
  return ignored;
}

test('the icon build copies every workspace project the lockfile records', async () => {
  const [lockfile, dockerfile, dockerignore] = await Promise.all([
    read('pnpm-lock.yaml'),
    read('Dockerfile'),
    read('.dockerignore'),
  ]);
  const projects = lockfileProjects(lockfile);
  assert(projects.includes('packages/core'), 'The lockfile lists no projects.');
  const copies = stageCopies(dockerfile, 'dependencies');
  for (const project of projects) {
    const manifest = `${project}/package.json`;
    assert(
      copies.includes(manifest),
      `The Dockerfile's dependencies stage doesn't copy ${manifest}.`,
    );
    assert(
      !dockerIgnores(dockerignore, manifest),
      `.dockerignore keeps ${manifest} out of the build context.`,
    );
  }
});
