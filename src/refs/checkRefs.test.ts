import { describe, expect, it } from 'vitest';

import { checkRefs } from './checkRefs.ts';

const action = {
  path: '.github/actions/one/action.yml',
  text: `inputs:
  needed: { required: true }
  optional: { required: false }
  defaulted: { required: true, default: x }
runs: { using: node24 }`,
};
const reusable = {
  path: '.github/workflows/ci.yml',
  text: 'on: { workflow_call: }\njobs: {}',
};
const check = (step: object, path = '.github/workflows/x.yml') =>
  checkRefs([
    action,
    reusable,
    {
      path,
      text: JSON.stringify({
        on: { push: null },
        jobs: { a: { steps: [step] } },
      }),
    },
  ]).map((f) => f.message);

describe('checkRefs', () => {
  it('accepts a $/ call with the inputs its target takes', () => {
    expect(
      check({ uses: '$/.github/actions/one', with: { needed: 1 } }),
    ).toEqual([]);
  });

  it("accepts other repos' actions and steps with no uses", () => {
    expect(check({ uses: 'actions/checkout@v7' })).toEqual([]);
    expect(check({ run: 'x' })).toEqual([]);
  });

  it.each([
    [
      'an unknown input',
      { uses: '$/.github/actions/one', with: { needed: 1, other: 2 } },
      'has no input other',
    ],
    [
      'a missing input',
      { uses: '$/.github/actions/one' },
      'needs the input needed',
    ],
    ['a missing target', { uses: '$/.github/actions/two' }, 'is not an action'],
    [
      'a workflow that cannot be called',
      { uses: '$/.github/workflows/x.yml' },
      'is not an action',
    ],
    ['a local path', { uses: './.github/actions/one' }, 'as $/'],
    [
      'a release of this repo',
      { uses: 'karmaniverous/ci/.github/actions/one@v1' },
      'as $/',
    ],
    [
      'a gha-workflows reference',
      { uses: 'some-owner/gha-workflows/x@v1' },
      'some-owner/gha-workflows',
    ],
  ])('refuses %s', (_, step, message) => {
    expect(check(step)).toEqual([expect.stringContaining(message)]);
  });

  it('refuses to call a workflow whose triggers are a list', () => {
    const path = '.github/workflows/x.yml';
    expect(
      checkRefs([
        { path, text: `on: [push]\njobs: { a: { uses: $/${path} } }` },
      ]),
    ).toHaveLength(1);
  });

  it("checks a composite action's own steps", () => {
    expect(
      checkRefs([
        {
          path: '.github/actions/two/action.yml',
          text: 'runs: { steps: [{ uses: ./x }] }',
        },
      ]),
    ).toHaveLength(1);
  });

  it('lets only the self-test call the workflow by local path', () => {
    const call = (path: string) =>
      checkRefs([
        reusable,
        { path, text: 'jobs: { ci: { uses: ./.github/workflows/ci.yml } }' },
      ]);
    expect(call('.github/workflows/self.yml')).toEqual([]);
    expect(call('.github/workflows/other.yml')).toHaveLength(1);
  });
});
