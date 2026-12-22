import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { git, useGitRepos } from '../testing/gitRepo.ts';
import { useTempRepos } from '../testing/tempRepo.ts';
import { runOrThrow } from '../tools/run.ts';
import { mergeHistory } from './mergeScan.ts';

const tempRepo = useTempRepos();
const gitRepo = useGitRepos(tempRepo);

const head = (root: string) => git(root, 'rev-parse', 'HEAD');

/** The files each commit adds and their text, under the merge it stands for. */
const historyOf = async (root: string, base = '') => {
  const history = await mergeHistory(root, base, await tempRepo());
  if (history === undefined) return undefined;
  const { dir, mergeOf } = history;
  const read = (...args: string[]) =>
    runOrThrow('git', args, { cwd: dir, encoding: 'latin1' });
  return Promise.all(
    [...mergeOf].map(async ([commit, merge]) => {
      const raw = await read(
        ...['diff-tree', '-r', '-z', '--root', '--raw', '--diff-filter=A'],
        ...['--no-commit-id', commit],
      );
      const entries = [
        ...raw.matchAll(/:\S+ \S+ \S+ (\S+) .\0([^\0]+)\0/g),
      ].map(async ([, id, name]) => [name, await read('cat-file', 'blob', id)]);
      return {
        merge,
        files: Object.fromEntries(await Promise.all(entries)) as object,
      };
    }),
  );
};

/** Commit a merge of HEAD and a side commit that adds files, named in latin1 bytes, itself. */
const slipIn = async (
  root: string,
  files: Record<string, string>,
  mode = '100644',
) => {
  const parent = await head(root);
  const side = await git(
    ...([root, 'commit-tree', '-m', 'side', '-p', parent] as const),
    `${parent}^{tree}`,
  );
  const entries: string[] = [];
  // One at a time: on Windows, two git processes that write the same object
  // at once can fail.
  for (const [name, text] of Object.entries(files)) {
    const id = await runOrThrow('git', ['hash-object', '-w', '--stdin'], {
      cwd: root,
      input: text,
    });
    entries.push(`${mode} ${id}\t${name}\0`);
  }
  await runOrThrow('git', ['update-index', '-z', '--index-info'], {
    cwd: root,
    encoding: 'latin1',
    input: entries.join(''),
  });
  const merge = await git(
    ...([
      root,
      'commit-tree',
      '-m',
      'merge',
      '-p',
      parent,
      '-p',
      side,
    ] as const),
    await git(root, 'write-tree'),
  );
  await git(root, 'update-ref', 'HEAD', merge);
  return merge;
};

/** A repo whose merge resolves a conflict, adds a file and drops one, and the commit before the branch. */
const conflicted = async () => {
  const root = await gitRepo({ 'gone.txt': 'x' });
  const base = await head(root);
  const write = (file: string, text: string) =>
    writeFile(join(root, file), text);
  await git(root, 'checkout', '-b', 'topic');
  await write('a.txt', 'topic');
  await write('topic.txt', 'topic');
  await git(root, 'add', '.');
  await git(root, 'commit', '-m', 'topic');
  await git(root, 'checkout', '-b', 'other', base);
  await write('a.txt', 'other');
  await git(root, 'commit', '-a', '-m', 'other');
  await expect(git(root, 'merge', 'topic')).rejects.toThrow('exited 1');
  await write('a.txt', 'resolved');
  await write('added.txt', 'slipped in');
  await git(root, 'rm', 'gone.txt');
  await git(root, 'add', '.');
  await git(root, 'commit', '-m', 'merge');
  return { root, base };
};

describe('mergeHistory', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each(['its base', 'the full history'])(
    'records what a merge changed itself, from %s',
    async (from) => {
      const { root, base } = await conflicted();
      expect(await historyOf(root, from === 'its base' ? base : '')).toEqual([
        {
          merge: await head(root),
          files: { 'a.txt': 'resolved', 'added.txt': 'slipped in' },
        },
      ]);
      expect(await git(root, 'status', '--porcelain')).toBe('');
    },
  );

  it('keeps merges apart, oldest first', async () => {
    const root = await gitRepo();
    const first = await slipIn(root, { 'one.txt': '1' });
    const second = await slipIn(root, { 'one.txt': '2', 'two.txt': '2' });
    expect(await historyOf(root)).toEqual([
      { merge: first, files: { 'one.txt': '1' } },
      { merge: second, files: { 'one.txt': '2', 'two.txt': '2' } },
    ]);
  });

  it('reads a file whole when an earlier merge had a link in its place', async () => {
    const root = await gitRepo();
    const first = await slipIn(root, { x: 'a.txt' }, '120000');
    const second = await slipIn(root, { x: 'text' });
    expect(await historyOf(root)).toEqual([
      { merge: first, files: { x: 'a.txt' } },
      { merge: second, files: { x: 'text' } },
    ]);
  });

  it('finds nothing in a clean merge, or one before the base', async () => {
    const { root } = await conflicted();
    const base = await head(root);
    await slipIn(root, {});
    expect(await historyOf(root, base)).toBeUndefined();
  });

  it('finds nothing in a merge that only deletes or moves a submodule', async () => {
    const root = await gitRepo({ 'gone.txt': 'x' });
    const id = await head(root);
    await git(root, 'rm', 'gone.txt');
    await git(root, 'update-index', '--add', '--cacheinfo', `160000,${id},sub`);
    await slipIn(root, {});
    expect(await historyOf(root)).toBeUndefined();
  });

  it("works whatever git's default object format is", async () => {
    const root = await gitRepo();
    const merge = await slipIn(root, { x: 'text' });
    vi.stubEnv('GIT_DEFAULT_HASH', 'sha256');
    expect(await historyOf(root)).toEqual([{ merge, files: { x: 'text' } }]);
  });

  it('reads every file name', async () => {
    const root = await gitRepo();
    // As latin1: a no-break space, an ideographic space, a space, invalid UTF-8.
    const names = ['\u00c2\u00a0a', '\u00e3\u0080\u0080b', ' c', 'caf\u00e9'];
    if (process.platform !== 'win32') names.push('"d"\\n\n');
    const files = Object.fromEntries(names.map((n) => [n, 'x']));
    expect(await historyOf(root, await head(root))).toBeUndefined();
    const merge = await slipIn(root, files);
    expect(await historyOf(root)).toEqual([{ merge, files }]);
  });

  it('reads what is committed, whatever .gitattributes says', async () => {
    const root = await gitRepo({
      '.gitattributes': 'b.txt working-tree-encoding=IBM037',
    });
    const merge = await slipIn(root, { 'b.txt': 'plain' });
    expect(await historyOf(root)).toEqual([
      { merge, files: { 'b.txt': 'plain' } },
    ]);
  });
});
