/**
 * Test helper: runs a committed action bundle as GitHub's runner does, with
 * its inputs and outputs in the environment. Spawns processes and writes to
 * temp directories.
 *
 * @module
 */
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { run, type RunResult } from '../tools/run.ts';
import type { RepoFiles } from './tempRepo.ts';

/** How an action is run. */
export interface ActionRun {
  /** Its inputs, by name. */
  inputs?: Record<string, string>;
  /** The event's payload. */
  payload?: object;
  /** More of the runner's variables. */
  env?: Record<string, string>;
  /** The working directory. */
  cwd?: string;
}

/** What an action did. */
export interface ActionResult extends RunResult {
  /** Its outputs, by name. */
  outputs: Record<string, string>;
}

/**
 * Return a function that runs one action's bundle.
 *
 * @param action - The action's name.
 * @param tempRepo - Writes files to a temp directory.
 * @returns A function that runs it and resolves to what it did.
 */
export const actionRunner =
  (action: string, tempRepo: (files: RepoFiles) => Promise<string>) =>
  async ({
    inputs = {},
    payload = {},
    env = {},
    cwd = '.',
  }: ActionRun): Promise<ActionResult> => {
    const runner = await tempRepo({ 'event.json': payload, output: '' });
    const result = await run(
      process.execPath,
      [resolve('.github/actions', action, 'index.mjs')],
      {
        cwd,
        env: {
          ...process.env,
          ...Object.fromEntries(
            Object.entries(inputs).map(([name, value]) => [
              `INPUT_${name.toUpperCase()}`,
              value,
            ]),
          ),
          GITHUB_EVENT_PATH: join(runner, 'event.json'),
          GITHUB_OUTPUT: join(runner, 'output'),
          NODE_OPTIONS: '',
          ...env,
        },
      },
    );
    const output = await readFile(join(runner, 'output'), 'utf8');
    return {
      ...result,
      outputs: Object.fromEntries(
        [...output.matchAll(/^(.+)<<(\S+)\r?\n([^]*?)\r?\n\2$/gm)].map(
          ([, name, , value]) => [name, value],
        ),
      ),
    };
  };
