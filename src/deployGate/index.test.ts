import { describe, expect, it } from 'vitest';

import { actionRunner } from '../testing/actionRunner.ts';
import { useTempRepos } from '../testing/tempRepo.ts';

const deployGate = actionRunner('ci-deploy-gate', useTempRepos());

const gate = (inputs: Record<string, string>) =>
  deployGate({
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

  it.each([
    ['limit', '0'],
    ['limit', '1.5'],
    ['limit', 'many'],
    ['wait-minutes', '-1'],
    ['poll-seconds', '0'],
  ])('refuses %s: %s', async (name, value) => {
    const { code, stdout } = await gate({ [name]: value });
    expect(stdout).toContain(`::error::${name} input`);
    expect(code).toBe(1);
  });
});
