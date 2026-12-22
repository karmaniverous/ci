/**
 * Finds what the history scan can't see: git shows no patch for a merge
 * commit, so a file that a merge itself changed (a conflict's resolution, or
 * anything slipped into it) is written out for TruffleHog to read. Spawns
 * git, writes to a scratch directory.
 *
 * @module
 */
import { mkdir, mkdtemp } from 'node:fs/promises';
import { join } from 'node:path';

import { runOrThrow } from '../tools/run.ts';

/** A merge commit's own content. */
export interface MergeContent {
  /** The merge commit. */
  commit: string;
  /** The directory that holds the files, each at its path in the repo. */
  dir: string;
}

const splitNul = (text: string) => text.split('\0').filter((s) => s !== '');

/** How many paths one git command takes: Windows limits a command line to 32 KB. */
const batchSize = 50;

/**
 * Write out the files each merge commit changed from every one of its parents.
 *
 * @param root - The repo root.
 * @param base - The commit to start after; empty for every merge in the checkout.
 * @param scratch - Where to write them.
 * @returns One entry per merge commit with content of its own.
 */
export const extractMerges = async (
  root: string,
  base: string,
  scratch: string,
): Promise<MergeContent[]> => {
  const git = (args: readonly string[], env?: NodeJS.ProcessEnv) =>
    runOrThrow('git', args, { cwd: root, env: { ...process.env, ...env } });
  const range = base === '' ? ['--all', 'HEAD'] : [`${base}..HEAD`];
  const merges = await git(['rev-list', '--merges', ...range]);
  const found: MergeContent[] = [];
  for (const commit of merges.split('\n').filter((c) => c !== '')) {
    const changed = splitNul(
      await git([
        ...['diff-tree', '-r', '-c', '-z', '--name-only'],
        ...['--no-commit-id', commit],
      ]),
    );
    if (changed.length === 0) continue;
    const kept = new Set(
      splitNul(await git(['ls-tree', '-r', '-z', '--name-only', commit])),
    );
    const paths = changed.filter((path) => kept.has(path));
    if (paths.length === 0) continue;

    const own = await mkdtemp(join(scratch, 'merge-'));
    const dir = join(own, 'files');
    await mkdir(dir);
    const env = { GIT_INDEX_FILE: join(own, 'index') };
    await git(['read-tree', commit], env);
    for (let i = 0; i < paths.length; i += batchSize)
      await git(
        [
          // A link is written as a file holding its target, never followed.
          ...['-c', 'core.symlinks=false', 'checkout-index'],
          ...[`--prefix=${dir.replaceAll('\\', '/')}/`, '--'],
          ...paths.slice(i, i + batchSize),
        ],
        env,
      );
    found.push({ commit, dir });
  }
  return found;
};
