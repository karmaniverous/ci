/**
 * The `ci-deploy-gate` action: waits while too many deploys are in progress,
 * then lets the job go on, with a warning when the wait ran out.
 *
 * @module
 */
import * as core from '@actions/core';

import { log } from '../actions/log.ts';
import { report } from '../actions/report.ts';
import { runAction } from '../actions/runAction.ts';
import { retry } from '../tools/retry.ts';
import { countDeploys, waitForTurn } from './gate.ts';
import { readLimits } from './options.ts';

await runAction(async () => {
  const command = core.getInput('command', { required: true });
  const limits = readLimits((name) => core.getInput(name));
  const opened = await waitForTurn({
    ...limits,
    count: () => retry(() => countDeploys(command), { log }),
    log,
  });
  core.setOutput('timed-out', !opened);
  if (!opened)
    report([
      {
        level: 'warning',
        message: `Still busy after ${String(limits.wait / 60_000)} minutes; deploying anyway`,
      },
    ]);
});
