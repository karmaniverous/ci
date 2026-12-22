import { describe, expect, it } from 'vitest';

import type { RunEvent } from '../actions/event.ts';
import { environmentsSchema, planEnvironment } from './environment.ts';

const map = {
  main: 'prod',
  'release/**': 'release',
  'release/special': 'special',
  'preview/*': '*',
  'team/*': 'team-*-dev',
};
const push = (branch: string): RunEvent => ({
  name: 'push',
  ref: `refs/heads/${branch}`,
  payload: {},
});

describe('planEnvironment', () => {
  it.each([
    ['main', 'prod'],
    ['release/1.2.3', 'release'],
    ['release/core/1.2.3', 'release'],
    // The branch's own entry wins over a pattern before it.
    ['release/special', 'special'],
    ['preview/blue', 'blue'],
    ['preview/$&', '$&'],
    ['team/red', 'team-red-dev'],
  ])('deploys %s to %s', (branch, environment) => {
    expect(planEnvironment(push(branch), map)).toEqual({
      branch,
      environment,
      deploy: true,
    });
  });

  it.each(['mainly', 'my/main', 'preview/a/b', 'release', 'toString'])(
    'gives %s no environment and no deploy',
    (branch) => {
      expect(planEnvironment(push(branch), map)).toEqual({
        branch,
        environment: '',
        deploy: false,
      });
    },
  );

  it('reads a dot in a pattern as a dot, and takes the first pattern that matches', () => {
    const versions = { 'v1.*': 'one', 'v*': 'any' };
    expect(planEnvironment(push('v1.2'), versions).environment).toBe('one');
    expect(planEnvironment(push('v1x2'), versions).environment).toBe('any');
  });

  it.each(['preview/prod', 'preview/Release'])(
    'refuses %s, whose environment belongs to another branch',
    (branch) => {
      expect(() => planEnvironment(push(branch), map)).toThrow(
        'has a branch of its own',
      );
    },
  );

  it.each([
    ['a manual run', { ...push('main'), name: 'workflow_dispatch' }, true],
    ['the schedule', { ...push('main'), name: 'schedule' }, false],
    [
      'a push that deletes the branch',
      { ...push('main'), payload: { deleted: true } },
      false,
    ],
  ])('deploys from %s: %s', (_, event, deploy) => {
    expect(planEnvironment(event, map)).toEqual({
      branch: 'main',
      environment: 'prod',
      deploy,
    });
  });

  it("gives a pull request its base branch's environment, without a deploy", () => {
    const event = {
      name: 'pull_request',
      ref: 'refs/pull/1/merge',
      payload: { pull_request: { base: { ref: 'main', sha: 'abc' } } },
    };
    expect(planEnvironment(event, map)).toEqual({
      branch: 'main',
      environment: 'prod',
      deploy: false,
    });
  });

  it('gives a tag no branch', () => {
    const tag = { name: 'push', ref: 'refs/tags/main', payload: {} };
    expect(planEnvironment(tag, { '**': 'any' })).toEqual({
      branch: '',
      environment: '',
      deploy: false,
    });
  });
});

describe('environmentsSchema', () => {
  it.each([
    ['an empty name', { main: ' ' }],
    ['a pattern with other special characters', { 'v[0-9]': 'x' }],
    ['a pattern with a ?', { 'v?': 'x' }],
    ['a pattern that excludes', { '!main': 'x' }],
    ['a * the pattern has nothing for', { main: '*' }],
    ['a * the pattern has two wildcards for', { '*/*': '*' }],
    ['two wildcards in the name', { 'a/*': '*-*' }],
    ['** in the name', { 'a/**': '**' }],
  ])('refuses %s', (_, environments) => {
    expect(environmentsSchema.safeParse(environments).success).toBe(false);
  });

  it('takes the patterns above', () => {
    expect(environmentsSchema.parse({ ...map, '**': 'dev' })).toEqual({
      ...map,
      '**': 'dev',
    });
  });
});
