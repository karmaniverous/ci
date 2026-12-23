/**
 * The `ci-superseded` action: fails a re-run whose branch has moved on, so
 * that an old commit is not deployed over a newer one.
 *
 * @module
 */
import * as core from '@actions/core';

import { env } from '../actions/env.ts';
import { log } from '../actions/log.ts';
import { runAction } from '../actions/runAction.ts';
import { refCommit } from '../tools/githubRef.ts';
import { supersededBy } from './superseded.ts';

await runAction(async () => {
  if (core.getInput('attempt', { required: true }) === '1') {
    log('A first attempt; only a re-run can be superseded');
    return;
  }
  const branch = core.getInput('branch', { required: true });
  const commit = core.getInput('sha', { required: true });
  const head = await refCommit(
    {
      api: env('GITHUB_API_URL'),
      repository: env('GITHUB_REPOSITORY'),
      token: core.getInput('token', { required: true }),
      retries: { log },
    },
    'branch',
    branch,
  );
  const reason = supersededBy(commit, branch, head);
  if (reason !== undefined) throw new Error(reason);
  log(`${commit} is still the newest commit of ${branch}`);
});
