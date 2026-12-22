/**
 * Runs `npm audit` over a repo's lockfile, with nothing installed. Spawns
 * npm, which sends the lockfile's package list to the registry.
 *
 * @module
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';

import { messageOf } from '../actions/messageOf.ts';
import { parseJsonOrThrow } from '../actions/parseOrThrow.ts';
import { run } from '../tools/run.ts';
import { type AuditReport, auditReportSchema } from './report.ts';

const command = 'npm audit --package-lock-only --omit=dev --json';

/** Options for {@link auditLockfile}. */
export interface AuditOptions {
  /** The repo root. */
  root: string;
  /** The wait before each retry, in milliseconds: one entry per retry. */
  retryDelays?: readonly number[];
  /** Runs the command and returns its standard output. */
  audit?: (cwd: string) => Promise<string>;
  /** Where each failed attempt is reported. */
  log?: (line: string) => void;
}

/** npm exits non-zero whenever it finds anything, so its output is the verdict. */
const npmAudit = async (cwd: string): Promise<string> => {
  const { stdout, stderr } = await run(command, [], { cwd, shell: true });
  if (stdout.trim() === '')
    throw new Error(`npm audit printed nothing: ${stderr.trim()}`);
  return stdout;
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
  retryDelays = [2_000, 10_000],
  audit = npmAudit,
  log,
}: AuditOptions): Promise<AuditReport> => {
  if (!existsSync(join(root, 'package-lock.json')))
    throw new Error('No package-lock.json to audit; commit the lockfile');
  for (const delay of [...retryDelays, undefined])
    try {
      return parseJsonOrThrow(
        auditReportSchema,
        await audit(root),
        `${command} output`,
      );
    } catch (error) {
      if (delay === undefined) throw error;
      log?.(`${messageOf(error)}; trying again`);
      await setTimeout(delay);
    }
  throw new Error('unreachable');
};
