/**
 * Runs TruffleHog over a repo's git history. Spawns git and TruffleHog,
 * writes the exclude list to a scratch directory; TruffleHog calls each
 * provider's API to verify what it finds.
 *
 * @module
 */
import { writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { run, runOrThrow } from '../tools/run.ts';
import { excludePatterns } from './excludes.ts';
import { mergeHistory } from './mergeScan.ts';
import { parseResults, type SecretResult } from './results.ts';

/** Options for {@link scanSecrets}. */
export interface ScanOptions {
  /** The TruffleHog executable. */
  command: string;
  /** The repo root, with its full history. */
  root: string;
  /** The commit to start after; empty for the full history. */
  base: string;
  /** The repo's exclude file, relative to the root. */
  excludeFile: string;
  /** Where to write the exclude list. */
  scratch: string;
  /** More TruffleHog arguments, with absolute paths. */
  extraArgs?: readonly string[];
  /** Where progress is reported. */
  log?: (line: string) => void;
}

/** Whether the repo has a commit. */
const hasCommit = async (cwd: string, sha: string) =>
  (await run('git', ['cat-file', '-e', `${sha}^{commit}`], { cwd })).code === 0;

/**
 * Scan a repo: from `base` to the checked-out commit, or all the history the
 * checkout holds, with what each merge commit changed itself.
 *
 * @param options - The repo, the range and the excludes.
 * @returns Every result, verified or not.
 * @throws Error on a shallow checkout, an unknown base or a scan that didn't finish.
 */
export const scanSecrets = async ({
  command,
  root,
  base,
  excludeFile,
  scratch,
  extraArgs = [],
  log,
}: ScanOptions): Promise<SecretResult[]> => {
  const shallow = await runOrThrow(
    'git',
    ['rev-parse', '--is-shallow-repository'],
    { cwd: root },
  );
  if (shallow !== 'false')
    throw new Error(
      'The checkout is shallow, so the scan would miss commits; check out with fetch-depth: 0',
    );
  if (base !== '' && !(await hasCommit(root, base)))
    throw new Error(`The base commit ${base} is not in the checkout`);

  const into = resolve(scratch);
  const patterns = await excludePatterns(resolve(root, excludeFile));
  const excludes = join(into, 'trufflehog-excludes.txt');
  await writeFile(excludes, `${patterns.join('\n')}\n`);
  log?.(
    `Scanning ${base === '' ? 'the full history' : `${base}..HEAD`}, excluding ${patterns.join(' ')}`,
  );

  const trufflehog = async (cwd: string, options: readonly string[]) => {
    const { code, stdout, stderr } = await run(
      command,
      [
        ...['git', 'file://.', ...options],
        '--json',
        '--no-update',
        '--results=verified,unverified,unknown',
        '--fail-on-scan-errors',
        `--exclude-paths=${excludes}`,
        ...extraArgs,
      ],
      { cwd },
    );
    if (code !== 0)
      throw new Error(`TruffleHog exited ${String(code)}: ${stderr.trim()}`);
    return parseResults(stdout);
  };

  const results = await trufflehog(
    root,
    base === '' ? [] : [`--since-commit=${base}`, '--branch=HEAD'],
  );
  const merges = await mergeHistory(root, base, into);
  if (merges === undefined) return results;
  const { dir, mergeOf } = merges;
  const ofMerges = await trufflehog(dir, ['--bare']);
  return [
    ...results,
    ...ofMerges.map((r) => ({
      ...r,
      commit: mergeOf.get(r.commit) ?? r.commit,
    })),
  ];
};
