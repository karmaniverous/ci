import { describe, expect, it } from 'vitest';

import { isReleaseTag, planEvent } from './event.ts';

describe('isReleaseTag', () => {
  it.each([
    ['refs/tags/1.2.3', true],
    ['refs/tags/core/1.2.3', true],
    ['refs/tags/1.2.3-0', false],
    ['refs/tags/core/1.2.3-beta.1', false],
    ['refs/tags/1.2.3+build', false],
    ['refs/tags/v1.2.3', false],
    ['refs/tags/1.2', false],
    ['refs/tags/other/1.2.3', false],
    ['refs/heads/release/1.2.3', false],
    ['refs/heads/1.2.3', false],
  ])('%s: %s', (ref, expected) => {
    expect(isReleaseTag(ref, ['core'])).toBe(expected);
  });
});

describe('planEvent', () => {
  it('scans a pull request from its base', () => {
    expect(
      planEvent(
        {
          name: 'pull_request',
          ref: 'refs/pull/1/merge',
          payload: { pull_request: { base: { ref: 'main', sha: 'abc' } } },
        },
        [],
      ),
    ).toEqual({ checks: true, release: false, scanBase: 'abc' });
  });

  it('scans the full history on a push', () => {
    expect(
      planEvent({ name: 'push', ref: 'refs/heads/main', payload: {} }, []),
    ).toEqual({ checks: true, release: false, scanBase: '' });
  });

  it('runs only Scan on the schedule', () => {
    expect(
      planEvent({ name: 'schedule', ref: 'refs/heads/main', payload: {} }, []),
    ).toEqual({ checks: false, release: false, scanBase: '' });
  });

  it('releases on a pushed release tag only', () => {
    const ref = 'refs/tags/1.2.3';
    expect(planEvent({ name: 'push', ref, payload: {} }, []).release).toBe(
      true,
    );
    expect(
      planEvent({ name: 'workflow_dispatch', ref, payload: {} }, []).release,
    ).toBe(false);
  });
});
