/**
 * The `ci-npm-audit` action: audits the lockfile's runtime dependencies and
 * fails on a high or critical advisory with no current exception.
 *
 * @module
 */
import { join } from 'node:path';

import * as core from '@actions/core';

import { log } from '../actions/log.ts';
import { report } from '../actions/report.ts';
import { runAction } from '../actions/runAction.ts';
import { auditLockfile } from './audit.ts';
import { readExceptions } from './exceptions.ts';
import { judgeAudit } from './report.ts';

await runAction(async () => {
  const root = core.getInput('working-directory') || '.';
  const file = core.getInput('exceptions-file');
  const findings = judgeAudit({
    report: await auditLockfile({ root, retries: { log } }),
    exceptions: await readExceptions(join(root, file)),
    file,
    today: new Date().toISOString().slice(0, 10),
  });
  report(findings);
  log(
    findings.length === 0
      ? 'No high or critical advisory in the runtime dependencies'
      : findings.map(({ level, message }) => `${level}: ${message}`).join('\n'),
  );
});
