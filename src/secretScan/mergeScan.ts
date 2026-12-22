/**
 * Finds what the history scan can't see: git shows no patch for a merge
 * commit, so the files that merges changed themselves (a conflict's
 * resolution, or anything slipped in) are recorded as ordinary commits in a
 * scratch repo, which TruffleHog can scan. Spawns git, writes to a scratch
 * directory. Contents go by object id and names as raw bytes, so no
 * attribute, filter or odd name changes what is scanned.
 *
 * @module
 */
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { runOrThrow } from '../tools/run.ts';

/** The merges' own content, as a repo to scan. */
export interface MergeHistory {
  /** The scratch repo, bare, with one commit per merge that has content of its own. */
  dir: string;
  /** The merge commit each of its commits stands for. */
  mergeOf: ReadonlyMap<string, string>;
}

/** One character per byte, so a file name in any encoding survives. */
const encoding = 'latin1';

/**
 * Read `git diff-tree -c --raw -z`: per file, a colon per parent, the modes,
 * the object ids and a status, then its name; the merge's own mode and id
 * come last.
 */
const changedFiles = (raw: string) => {
  const fields = raw.split('\0');
  return fields.flatMap((entry, i) => {
    if (i % 2 === 1 || entry === '') return [];
    const parents = entry.lastIndexOf(':') + 1;
    const values = entry.slice(parents).split(' ');
    return {
      mode: values[parents],
      id: values[2 * parents + 1],
      name: fields[i + 1],
    };
  });
};

const isContent = ({ mode }: { mode: string }) =>
  // 000000 is a deleted file, 160000 a submodule's commit.
  mode !== '000000' && mode !== '160000';

const quote = (name: string) =>
  `"${name.replace(/["\\]/g, String.raw`\$&`).replaceAll('\n', String.raw`\n`)}"`;

/**
 * Record what each merge commit changed from every one of its parents.
 *
 * @param root - The repo root.
 * @param base - The commit to start after; empty for every merge in the checkout.
 * @param scratch - Where to write the scratch repo; an absolute path.
 * @returns The history to scan, or `undefined` when no merge has content of its own.
 */
export const mergeHistory = async (
  root: string,
  base: string,
  scratch: string,
): Promise<MergeHistory | undefined> => {
  const git = (...args: string[]) =>
    runOrThrow('git', args, { cwd: root, encoding });
  const range = base === '' ? ['--all', 'HEAD'] : [`${base}..HEAD`];
  const list = await git('rev-list', '--merges', '--reverse', ...range);
  const merges: string[] = [];
  const stream: string[] = [];
  for (const merge of list.split('\n').filter((c) => c !== '')) {
    const files = changedFiles(
      await git(
        'diff-tree',
        '-r',
        '-c',
        '-z',
        '--raw',
        '--no-commit-id',
        merge,
      ),
    ).filter(isContent);
    if (files.length === 0) continue;
    merges.push(merge);
    stream.push(
      // No parent, so TruffleHog reads each file whole: a difference from
      // another merge could hide a rename or a change of type.
      `commit refs/heads/merges/${String(merges.length)}`,
      `mark :${String(merges.length)}`,
      'committer ci <ci> 0 +0000',
      'data 0',
      ...files.map(({ mode, id, name }) => `M ${mode} ${id} ${quote(name)}`),
      '',
    );
  }
  if (merges.length === 0) return undefined;

  const dir = await mkdtemp(join(scratch, 'merges-'));
  // The only format TruffleHog reads, whatever this git's default is.
  await git('init', '--bare', '--object-format=sha1', dir);
  // The files' contents stay in the scanned repo's object store.
  const objects = await runOrThrow(
    'git',
    ['rev-parse', '--path-format=absolute', '--git-path', 'objects'],
    { cwd: root },
  );
  await writeFile(join(dir, 'objects', 'info', 'alternates'), `${objects}\n`);
  await runOrThrow('git', ['fast-import', '--quiet', '--export-marks=marks'], {
    cwd: dir,
    encoding,
    input: `${stream.join('\n')}\n`,
  });
  const marks = await readFile(join(dir, 'marks'), 'utf8');
  return {
    dir,
    mergeOf: new Map(
      marks
        .trim()
        .split('\n')
        .map((line) => line.slice(1).split(' '))
        .map(([mark, commit]) => [commit, merges[Number(mark) - 1]]),
    ),
  };
};
