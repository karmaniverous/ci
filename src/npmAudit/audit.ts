/**
 * Runs `npm audit` over a repo's lockfile, with nothing installed. Works on
 * a copy of the lockfile and manifests alone, so no `.npmrc` in the repo can
 * turn the audit off or send it elsewhere. Spawns npm, which sends the
 * lockfile's package list to the registry.
 *
 * @module
 */
import { existsSync } from 'node:fs';
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { z } from 'zod';

import { parseJsonOrThrow } from '../actions/parseOrThrow.ts';
import { retry, type RetryOptions } from '../tools/retry.ts';
import { run } from '../tools/run.ts';
import { type AuditReport, auditReportSchema } from './report.ts';

const command = 'npm audit --package-lock-only --omit=dev --json';
/** The lockfiles npm reads, the one it prefers first. */
const lockfiles = ['npm-shrinkwrap.json', 'package-lock.json'];

const lockSchema = z.looseObject({
  // A lockfile from before npm 7 has none, and no workspaces.
  packages: z.record(z.string(), z.unknown()).default({}),
});

/** Options for {@link auditLockfile}. */
export interface AuditOptions {
  /** The repo root. */
  root: string;
  /** How a failed audit is retried. */
  retries?: RetryOptions;
  /** Runs the command and returns its standard output. */
  audit?: (cwd: string) => Promise<string>;
}

/** npm exits non-zero whenever it finds anything, so its output is the verdict. */
const npmAudit = async (cwd: string): Promise<string> => {
  const { stdout, stderr } = await run(command, [], { cwd, shell: true });
  if (stdout.trim() === '')
    throw new Error(`npm audit printed nothing: ${stderr.trim()}`);
  return stdout;
};

/** Copy the lockfile, and the manifest of the root and of every workspace package it lists. */
const copyManifests = async (root: string, lockfile: string, into: string) => {
  const path = join(root, lockfile);
  const { packages } = parseJsonOrThrow(
    lockSchema,
    await readFile(path, 'utf8'),
    lockfile,
  );
  await cp(path, join(into, lockfile));
  // A key is a package's directory; one under node_modules is a dependency.
  const dirs = Object.keys(packages).filter(
    (dir) => !/(?:^|\/)(?:node_modules|\.\.)(?:\/|$)/.test(dir),
  );
  for (const dir of new Set(['', ...dirs])) {
    const manifest = join(dir, 'package.json');
    if (existsSync(join(root, manifest)))
      await cp(join(root, manifest), join(into, manifest));
  }
};

/**
 * Audit a repo's runtime dependencies.
 *
 * @param options - The repo root and the retry policy.
 * @returns npm's report.
 * @throws Error when there is no lockfile, or npm gives no report after every retry.
 */
export const auditLockfile = async ({
  root,
  retries,
  audit = npmAudit,
}: AuditOptions): Promise<AuditReport> => {
  const lockfile = lockfiles.find((file) => existsSync(join(root, file)));
  if (lockfile === undefined)
    throw new Error('No package-lock.json to audit; commit the lockfile');
  const scratch = await mkdtemp(
    join(process.env.RUNNER_TEMP ?? tmpdir(), 'ci-npm-audit-'),
  );
  try {
    await copyManifests(root, lockfile, scratch);
    return await retry(
      async () =>
        parseJsonOrThrow(
          auditReportSchema,
          await audit(scratch),
          `${command} output`,
        ),
      retries,
    );
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
};
