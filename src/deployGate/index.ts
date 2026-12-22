/**
 * The `ci-deploy-gate` action: waits while too many deploys are in progress,
 * then lets the job go on, with a warning when the wait ran out.
 *
 * @module
 */
import * as core from '@actions/core';
import { z } from 'zod';

import { log } from '../actions/log.ts';
import { parseOrThrow } from '../actions/parseOrThrow.ts';
import { report } from '../actions/report.ts';
import { runAction } from '../actions/runAction.ts';
import { retry } from '../tools/retry.ts';
import { countDeploys, waitForTurn } from './gate.ts';

const number = (name: string, schema: z.ZodNumber) =>
  parseOrThrow(
    z.string().trim().min(1).pipe(z.coerce.number()).pipe(schema),
    core.getInput(name, { required: true }),
    `${name} input`,
  );

await runAction(async () => {
  const command = core.getInput('command', { required: true });
  const minutes = number('wait-minutes', z.number().min(0));
  const opened = await waitForTurn({
    count: () => retry(() => countDeploys(command), { log }),
    limit: number('limit', z.int().min(1)),
    wait: minutes * 60_000,
    poll: number('poll-seconds', z.number().min(1)) * 1_000,
    log,
  });
  core.setOutput('timed-out', !opened);
  if (!opened)
    report([
      {
        level: 'warning',
        message: `Still busy after ${String(minutes)} minutes; deploying anyway`,
      },
    ]);
});
