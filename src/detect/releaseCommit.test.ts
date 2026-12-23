import { describe, expect, it } from 'vitest';

import { releaseTagOn, tagsOf } from './releaseCommit.ts';

const caller = '.github/workflows/ci.yml';
const both = "on: { push: { tags: ['*.*.*', '**/*.*.*'] } }";

/** Look for tags as a push of commit `abc` to main does. */
const find = (
  candidates: string[],
  commits: Record<string, string>,
  {
    name = 'push',
    ref = 'refs/heads/main',
    text = both,
    path = caller,
    commits: pushed,
  }: {
    name?: string;
    ref?: string;
    text?: string;
    path?: string;
    commits?: { id: string }[];
  } = {},
) =>
  releaseTagOn({
    event: { name, ref, payload: { commits: pushed } },
    files: [{ path, text }],
    candidates,
    tags: {
      sha: 'abc',
      workflow: `owner/repo/${caller}@refs/heads/main`,
      list: () =>
        Promise.resolve(
          Object.entries(commits).map(([name, commit]) => ({ name, commit })),
        ),
    },
  });

describe('tagsOf', () => {
  it("is each package's version, after its folder's name in a workspace", () => {
    expect(
      tagsOf([
        { dir: '.', version: '1.2.3' },
        { dir: 'packages/core', version: '2.0.0-0' },
        { dir: 'packages/none', version: undefined },
        { dir: 'packages/odd', version: 'v1.2.3' },
      ]),
    ).toEqual(['1.2.3', 'core/2.0.0-0']);
  });
});

describe('releaseTagOn', () => {
  it.each([
    ['refs/heads/main', '1.2.3'],
    ['refs/heads/release/core/1.2.3-0', 'core/1.2.3-0'],
  ])('finds the tag of a release pushed to %s', async (ref, tag) => {
    const found = await find(['0.0.0', tag], { [tag]: 'abc' }, { ref });
    expect(found?.tag).toBe(tag);
    expect(found?.finding.level).toBe('notice');
  });

  it.each([
    ['whose tag is not there', {}],
    ['after the release', { '1.2.3': 'older' }],
    ['pushed on top of the release', { '1.2.3': 'earlier' }],
  ])('leaves a commit %s to this run', async (_, commits) => {
    expect(
      await find(['1.2.3'], commits, {
        commits: [{ id: 'earlier' }, { id: 'abc' }],
      }),
    ).toBeUndefined();
  });

  it.each([
    ["the tag's own push", { ref: 'refs/tags/1.2.3' }],
    ['a run started by hand', { name: 'workflow_dispatch' }],
    ['the schedule', { name: 'schedule' }],
  ])('leaves %s a full run', async (_, given) => {
    expect(await find(['1.2.3'], { '1.2.3': 'abc' }, given)).toBeUndefined();
  });

  it.each([
    ['runs on no tags', { text: 'on: { push: { branches: [main] } }' }],
    ['runs on other tags', { text: "on: { push: { tags: ['v*'] } }" }],
    ['excludes tags', { text: "on: { push: { tags: ['*.*.*', '!1.*'] } }" }],
    [
      'has a filter this cannot read',
      { text: "on: { push: { tags: ['*.*.*', '[0-9]+'] } }" },
    ],
    [
      'repeats a character',
      { text: "on: { push: { tags: ['*.*.*', '1+'] } }" },
    ],
    ['is not YAML', { text: 'on: [' }],
    ['is another file', { path: '.github/workflows/own.yml' }],
  ])('leaves the run a full one when the workflow %s', async (_, given) => {
    expect(await find(['1.2.3'], { '1.2.3': 'abc' }, given)).toBeUndefined();
  });

  it('reads a single tag pattern', async () => {
    const found = await find(
      ['1.2.3'],
      { '1.2.3': 'abc' },
      { text: "on: { push: { tags: '*.*.*' } }" },
    );
    expect(found?.tag).toBe('1.2.3');
  });

  it.each([
    ['of one commit', 'abc'],
    ['of several commits', 'earlier'],
  ])(
    'counts the tags %s in a push, as GitHub starts no run for more than three',
    async (_, commit) => {
      const release = { '1.2.3': 'abc' };
      const two = { 'a/1.0.0': commit, v1: commit };
      const given = { commits: [{ id: 'earlier' }, { id: 'abc' }] };
      expect(
        (await find(['1.2.3'], { ...two, ...release, old: 'old' }, given))?.tag,
      ).toBe('1.2.3');
      expect(
        await find(['1.2.3'], { ...two, ...release, latest: commit }, given),
      ).toBeUndefined();
    },
  );

  it("warns, and leaves the run a full one, when GitHub can't say", async () => {
    const found = await releaseTagOn({
      event: { name: 'push', ref: 'refs/heads/main', payload: {} },
      files: [{ path: caller, text: both }],
      candidates: ['1.2.3'],
      tags: {
        sha: 'abc',
        workflow: `owner/repo/${caller}@x`,
        list: () => Promise.reject(new Error('answered 502')),
      },
    });
    expect(found?.tag).toBeUndefined();
    expect(found?.finding).toMatchObject({
      level: 'warning',
      message: expect.stringContaining('answered 502') as string,
    });
  });
});
