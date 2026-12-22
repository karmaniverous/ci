import { describe, expect, it } from 'vitest';

import { actionRunner } from '../testing/actionRunner.ts';
import { useTempRepos } from '../testing/tempRepo.ts';

const environment = actionRunner('ci-environment', useTempRepos());

const env = { GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/heads/main' };

describe('ci-environment', () => {
  it("sets its outputs from the event and the caller's map", async () => {
    const { code, outputs } = await environment({
      inputs: { environments: '{ "main": "prod" }' },
      env,
    });
    expect(outputs).toEqual({
      branch: 'main',
      environment: 'prod',
      deploy: 'true',
    });
    expect(code).toBe(0);
  });

  it('fails with no outputs on a map it cannot read', async () => {
    const { code, stdout, outputs } = await environment({
      inputs: { environments: '{ "main": 1 }' },
      env,
    });
    expect(stdout).toContain('::error::environments input');
    expect(outputs).toEqual({});
    expect(code).toBe(1);
  });
});
