/**
 * The `ci-detect` action: reads its inputs and the event, runs Detect,
 * reports every problem and sets the outputs the later jobs use.
 *
 * @module
 */
import * as core from '@actions/core';
import { formatDetection } from '@karmaniverous/repo-tools';

import { env } from '../actions/env.ts';
import { readEvent } from '../actions/event.ts';
import { log } from '../actions/log.ts';
import { report } from '../actions/report.ts';
import { runAction } from '../actions/runAction.ts';
import { remoteTags } from '../tools/remoteTags.ts';
import { runOrThrow } from '../tools/run.ts';
import { detect } from './detect.ts';
import { inputNames, type RawInputs } from './inputs.ts';

await runAction(async () => {
  const root = core.getInput('working-directory') || '.';
  const sha = await runOrThrow('git', ['rev-parse', 'HEAD'], { cwd: root });
  const { findings, plan } = await detect({
    root,
    inputs: Object.fromEntries(
      inputNames.map((name) => [name, core.getInput(name)]),
    ) as RawInputs,
    event: await readEvent(),
    // Someone who runs it all again wants it all to run.
    tags:
      core.getBooleanInput('once-per-release') &&
      env('GITHUB_RUN_ATTEMPT') === '1'
        ? {
            sha,
            workflow: env('GITHUB_WORKFLOW_REF'),
            list: () =>
              remoteTags({
                server: env('GITHUB_SERVER_URL'),
                repository: env('GITHUB_REPOSITORY'),
                token: core.getInput('token', { required: true }),
                retries: { log },
              }),
          }
        : undefined,
  });
  report(findings);
  if (plan === undefined) return;

  const outputs = {
    sha,
    shape: plan.detection.shape,
    publishable: plan.publishable,
    'node-floor': plan.nodeFloor,
    'node-version': plan.nodeVersion,
    matrix: plan.matrix,
    'package-script': plan.packageScript,
    'docs-script': plan.docsScript,
    jobs: plan.jobs,
    'scan-base': plan.scanBase,
  };
  log(
    [
      formatDetection(plan.detection),
      ...Object.entries(outputs).map(
        ([name, value]) =>
          `${name}: ${typeof value === 'string' ? value : JSON.stringify(value)}`,
      ),
    ].join('\n'),
  );
  for (const [name, value] of Object.entries(outputs))
    core.setOutput(name, value);
});
