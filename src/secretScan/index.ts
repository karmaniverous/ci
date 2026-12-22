/**
 * The `ci-secret-scan` action: installs the pinned TruffleHog, scans the
 * repo's history and fails on a verified secret.
 *
 * @module
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import * as core from '@actions/core';

import { log } from '../actions/log.ts';
import { report } from '../actions/report.ts';
import { runAction } from '../actions/runAction.ts';
import { installTool } from '../tools/installTool.ts';
import { trufflehog } from '../tools/pins.ts';
import { describeResult, secretFindings } from './results.ts';
import { scanSecrets } from './scan.ts';

await runAction(async () => {
  const scratch = await mkdtemp(
    join(process.env.RUNNER_TEMP ?? tmpdir(), 'ci-secret-scan-'),
  );
  try {
    const root = core.getInput('working-directory') || '.';
    const config = core.getInput('config-file');
    const results = await scanSecrets({
      command: await installTool(trufflehog, {
        into: scratch,
        retries: { log },
      }),
      root,
      base: core.getInput('base'),
      excludeFile: core.getInput('exclude-file'),
      scratch,
      extraArgs: config === '' ? [] : [`--config=${resolve(root, config)}`],
      log,
    });
    report(secretFindings(results));
    const verified = results.filter((r) => r.verified).length;
    log(
      [
        ...results.map(
          (r) => `${r.verified ? 'live' : 'possible'}: ${describeResult(r)}`,
        ),
        `${String(verified)} live secret(s), ${String(results.length - verified)} possible`,
      ].join('\n'),
    );
    core.setOutput('verified', verified);
    core.setOutput('unverified', results.length - verified);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
});
