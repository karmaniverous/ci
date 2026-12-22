/**
 * Test helper: throwaway git repos with one commit, and git run with an
 * identity and no hooks. Spawns git.
 *
 * @module
 */
import { runOrThrow } from '../tools/run.ts';
import type { RepoFiles } from './tempRepo.ts';

/**
 * Run git in a repo.
 *
 * @param cwd - The repo.
 * @param args - The arguments.
 * @returns Its output, trimmed.
 */
export const git = (cwd: string, ...args: string[]): Promise<string> =>
  runOrThrow(
    'git',
    [
      ...['-c', 'user.name=ci', '-c', 'user.email=ci@example.invalid'],
      ...['-c', 'core.hooksPath=', ...args],
    ],
    { cwd },
  );

/**
 * Make git repos from the calling test file's temp repos.
 *
 * @param tempRepo - What `useTempRepos` returned.
 * @returns A function that writes files, commits them and resolves to the repo's root.
 */
export const useGitRepos =
  (tempRepo: (files?: RepoFiles) => Promise<string>) =>
  async (files: RepoFiles = {}): Promise<string> => {
    const root = await tempRepo({ 'a.txt': 'a', ...files });
    await git(root, 'init', '--object-format=sha1');
    await git(root, 'add', '.');
    await git(root, 'commit', '-m', 'one');
    return root;
  };
