/**
 * The `ci-environment` action: maps the run's branch to its environment and
 * sets whether the run may deploy there.
 *
 * @module
 */
import * as core from '@actions/core';

import { readEvent } from '../actions/event.ts';
import { log } from '../actions/log.ts';
import { parseJsonOrThrow } from '../actions/parseOrThrow.ts';
import { runAction } from '../actions/runAction.ts';
import { environmentsSchema, planEnvironment } from './environment.ts';

await runAction(async () => {
  const environments = parseJsonOrThrow(
    environmentsSchema,
    core.getInput('environments', { required: true }),
    'environments input',
  );
  const plan = Object.entries(planEnvironment(await readEvent(), environments));
  log(plan.map(([name, value]) => `${name}: ${String(value)}`).join('\n'));
  for (const [name, value] of plan) core.setOutput(name, value);
});
