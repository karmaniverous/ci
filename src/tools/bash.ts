/**
 * Finds the Bash to run scripts with, and holds the options GitHub's
 * `shell: bash` gives it. Spawns Git.
 *
 * @module
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { runOrThrow } from './run.ts';

/** The options GitHub's `shell: bash` passes: no startup files, stop at the first failure, pipes included. */
export const BASH_ARGS = ['--noprofile', '--norc', '-eo', 'pipefail'] as const;

/**
 * Find Bash. On Windows that is Git's: the `bash` on the path can be the one
 * that starts WSL, which may have no Linux to start. Git's starts a second
 * Bash and waits, so stopping it on a timeout can leave the script running.
 *
 * @param platform - The operating system; this one by default.
 * @param gitExecPath - Gets the folder of Git's own programs, three below Git's root.
 * @returns The path of Git's Bash on Windows, else `bash`; `bash` too when
 * Git or its Bash can't be found.
 */
export const findBash = async (
  platform: NodeJS.Platform = process.platform,
  gitExecPath = () => runOrThrow('git', ['--exec-path']),
): Promise<string> => {
  if (platform !== 'win32') return 'bash';
  const execPath = await gitExecPath().catch(() => undefined);
  if (execPath === undefined) return 'bash';
  const path = resolve(execPath, '../../../bin/bash.exe');
  return existsSync(path) ? path : 'bash';
};
