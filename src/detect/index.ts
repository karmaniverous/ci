/**
 * The `ci-detect` action: reads its inputs and the event, runs Detect,
 * reports every problem and sets the outputs the later jobs use.
 *
 * @module
 */
import { readFile } from 'node:fs/promises';

import * as core from '@actions/core';
import { formatDetection } from '@karmaniverous/repo-tools';

import { log } from '../actions/log.ts';
import { parseJsonOrThrow } from '../actions/parseOrThrow.ts';
import { report } from '../actions/report.ts';
import { runAction } from '../actions/runAction.ts';
import { runOrThrow } from '../tools/run.ts';
import { detect } from './detect.ts';
import { eventPayloadSchema } from './event.ts';

const env = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set; run this in GitHub Actions`);
  return value;
};

await runAction(async () => {
  const root = core.getInput('working-directory') || '.';
  const { findings, plan } = await detect({
    root,
    config: core.getInput('config'),
    event: {
      name: env('GITHUB_EVENT_NAME'),
      ref: env('GITHUB_REF'),
      payload: parseJsonOrThrow(
        eventPayloadSchema,
        await readFile(env('GITHUB_EVENT_PATH'), 'utf8'),
        'event payload',
      ),
    },
  });
  report(findings);
  if (plan === undefined) return;

  const outputs = {
    sha: await runOrThrow('git', ['rev-parse', 'HEAD'], { cwd: root }),
    shape: plan.detection.shape,
    publishable: plan.publishable,
    'node-floor': plan.nodeFloor,
    matrix: plan.matrix,
    'extra-checks': plan.extraChecks,
    checks: plan.checks,
    docs: plan.docs,
    'publish-docs': plan.publishDocs,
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
