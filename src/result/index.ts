/**
 * The `ci-result` action: fails unless every planned job of the run
 * succeeded.
 *
 * @module
 */
import * as core from '@actions/core';

import { log } from '../actions/log.ts';
import { parseJsonOrThrow } from '../actions/parseOrThrow.ts';
import { report } from '../actions/report.ts';
import { runAction } from '../actions/runAction.ts';
import { judge, needsSchema, plannedSchema } from './result.ts';

await runAction(() => {
  const needs = parseJsonOrThrow(
    needsSchema,
    core.getInput('needs', { required: true }),
    'needs input',
  );
  log(
    Object.entries(needs)
      .map(([id, { result }]) => `${id}: ${result}`)
      .join('\n'),
  );
  const planned = parseJsonOrThrow(
    plannedSchema,
    core.getInput('planned') || '[]',
    'planned input',
  );
  report(judge(needs, planned));
});
