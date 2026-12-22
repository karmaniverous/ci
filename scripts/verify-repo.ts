/**
 * `verify:repo`, this repo's own gates after the shared ones: the committed
 * bundles match the source, `ci` refers to itself only by `$/`, and
 * actionlint passes. Downloads the pinned actionlint to a temp directory,
 * which it removes.
 *
 * @module
 */
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { readWorkflowFiles } from '../src/detect/workflows.ts';
import { checkRefs } from '../src/refs/checkRefs.ts';
import { actionlint } from '../src/tools/pins.ts';
import { run } from '../src/tools/run.ts';
import { buildBundles } from './bundles.ts';
import { toolPath } from './tool.ts';

const root = resolve(import.meta.dirname, '..');

const staleBundles = async (): Promise<string[]> => {
  const problems: string[] = [];
  for (const { path, text } of await buildBundles())
    if (!existsSync(path) || (await readFile(path, 'utf8')) !== text)
      problems.push(`${path} is stale; run npm run bundle`);
  return problems;
};

const lintWorkflows = async (): Promise<string[]> => {
  const scratch = await mkdtemp(join(tmpdir(), 'ci-actionlint-'));
  try {
    const { code, stdout, stderr } = await run(
      await toolPath(actionlint, scratch),
      [],
      { cwd: root },
    );
    return code === 0 ? [] : [`${stdout}${stderr}`.trim()];
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
};

const gates: Readonly<Record<string, () => Promise<string[]>>> = {
  bundles: staleBundles,
  references: async () =>
    checkRefs(await readWorkflowFiles(root)).map((f) => f.message),
  actionlint: lintWorkflows,
};

for (const [name, gate] of Object.entries(gates)) {
  const problems = await gate();
  process.stdout.write(
    `${name}: ${problems.length === 0 ? 'ok' : `failed\n${problems.join('\n')}`}\n`,
  );
  if (problems.length > 0) process.exitCode = 1;
}
