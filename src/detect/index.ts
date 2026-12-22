/**
 * The `ci-detect` action: reads its inputs and the event, runs Detect,
 * reports every problem and sets the outputs the later jobs use.
 *
 * @module
 */
import * as core from '@actions/core';
import { formatDetection } from '@karmaniverous/repo-tools';

import { readEvent } from '../actions/event.ts';
import { log } from '../actions/log.ts';
import { report } from '../actions/report.ts';
import { runAction } from '../actions/runAction.ts';
import { runOrThrow } from '../tools/run.ts';
import { detect } from './detect.ts';

await runAction(async () => {
  const root = core.getInput('working-directory') || '.';
  const { findings, plan } = await detect({
    root,
    config: core.getInput('config'),
    event: await readEvent(),
  });
  report(findings);
  if (plan === undefined) return;

  const outputs = {
    sha: await runOrThrow('git', ['rev-parse', 'HEAD'], { cwd: root }),
    shape: plan.detection.shape,
    publishable: plan.publishable,
    'node-floor': plan.nodeFloor,
    'node-version': plan.nodeVersion,
    matrix: plan.matrix,
    'extra-checks': plan.extraChecks,
    jobs: plan.jobs,
    deploy: plan.deploy,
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
