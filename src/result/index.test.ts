import { describe, expect, it } from 'vitest';

import { actionRunner } from '../testing/actionRunner.ts';
import { useTempRepos } from '../testing/tempRepo.ts';

const result = actionRunner('ci-result', useTempRepos());

const runAction = (needs: object, planned: string) =>
  result({ inputs: { needs: JSON.stringify(needs), planned } });
const passed = { result: 'success', outputs: { sha: 'abc' } };

describe('ci-result', () => {
  it('passes a run whose planned jobs succeeded, listing each result', async () => {
    const { code, stdout } = await runAction(
      { detect: passed, scan: { result: 'success', outputs: {} } },
      '["scan"]',
    );
    expect(stdout).toContain('scan: success');
    expect(code).toBe(0);
  });

  it.each([
    ['a failed job', { detect: { result: 'failure' } }, '', 'detect: failure'],
    ['no plan', { detect: passed }, '', 'no job was planned'],
    ['a plan it cannot read', { detect: passed }, '[1]', 'planned input'],
    [
      'a result it does not know',
      { detect: { result: 'odd' } },
      '[]',
      'needs input',
    ],
  ])('fails on %s', async (_, needs, planned, message) => {
    const { code, stdout } = await runAction(needs, planned);
    expect(stdout).toContain(`::error::${message}`);
    expect(code).toBe(1);
  });
});
