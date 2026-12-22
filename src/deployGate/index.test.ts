import { describe, expect, it } from 'vitest';

import { actionRunner } from '../testing/actionRunner.ts';
import { useTempRepos } from '../testing/tempRepo.ts';

const tempRepo = useTempRepos();
const deployGate = actionRunner('ci-deploy-gate', tempRepo);

const gate = (inputs: Record<string, string>, cwd = '.') =>
  deployGate({
    cwd,
    inputs: {
      command: 'echo 1',
      limit: '2',
      'wait-minutes': '0',
      'poll-seconds': '1',
      ...inputs,
    },
  });

describe('ci-deploy-gate', () => {
  it('lets a deploy go below the limit', async () => {
    const { code, stdout, outputs } = await gate({});
    expect(outputs).toEqual({ 'timed-out': 'false' });
    expect(stdout).not.toContain('::warning');
    expect(code).toBe(0);
  });

  it('warns and goes on when the wait runs out', async () => {
    const { code, stdout, outputs } = await gate({ limit: '1' });
    expect(outputs).toEqual({ 'timed-out': 'true' });
    expect(stdout).toContain('::warning::Still busy after 0 minutes');
    expect(code).toBe(0);
  });

  it('tries a failed command again', async () => {
    const { code, outputs } = await gate(
      { command: '[ -e tried ] && echo 1 || { touch tried; exit 1; }' },
      await tempRepo({}),
    );
    expect(outputs).toEqual({ 'timed-out': 'false' });
    expect(code).toBe(0);
  });

  it('fails on an input it cannot read', async () => {
    const { code, stdout } = await gate({ limit: 'many' });
    expect(stdout).toContain('::error::limit input');
    expect(code).toBe(1);
  });
});
