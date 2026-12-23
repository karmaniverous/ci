import { describe, expect, it } from 'vitest';

import type { RunEvent } from '../actions/event.ts';
import { type RepoFiles, useTempRepos } from '../testing/tempRepo.ts';
import { detect, type RunPlan } from './detect.ts';
import type { RawInputs } from './inputs.ts';

const tempRepo = useTempRepos();
const push: RunEvent = { name: 'push', ref: 'refs/heads/main', payload: {} };

const library = {
  name: 'lib',
  engines: { node: '>=22.13' },
  scripts: { docs: 'typedoc' },
};
const workspaces: RepoFiles = {
  'package.json': {
    name: 'root',
    private: true,
    workspaces: ['packages/*'],
    engines: { node: '>=24' },
  },
  '.nvmrc': '24\n',
  'packages/core/package.json': { name: 'core' },
  'packages/service/package.json': {
    name: 'service',
    private: true,
    engines: { node: '>=24.22.2' },
  },
  'packages/template/package.json': {
    name: 'template',
    engines: { node: '>=99' },
  },
  'packages/template/gitignore': '',
};

/** What a caller gives, for a repo with docs or without. */
const caller = {
  'package-commands': '["npm run verify"]',
  'docs-commands': '',
  'node-versions': '',
  os: '',
};
const withDocs = { ...caller, 'docs-commands': '["npm run docs"]' };

const run = async (
  files: RepoFiles,
  event = push,
  inputs: Partial<RawInputs> = {},
) =>
  detect({
    root: await tempRepo(files),
    inputs: { ...caller, ...inputs },
    event,
  });

const planOf = async (...args: Parameters<typeof run>): Promise<RunPlan> => {
  const { findings, plan } = await run(...args);
  expect(findings).toEqual([]);
  if (plan === undefined) throw new Error('no plan');
  return plan;
};

const errorsOf = async (...args: Parameters<typeof run>) => {
  const { findings, plan } = await run(...args);
  expect(plan).toBeUndefined();
  return findings.map((f) => f.message);
};

describe('detect', () => {
  it('plans a single-package library, checking the tarball once, on the lowest Node', async () => {
    expect(
      await planOf({ 'package.json': library, '.nvmrc': '24' }, push, withDocs),
    ).toMatchObject({
      detection: { shape: 'root' },
      publishable: ['.'],
      nodeFloor: '22.13.0',
      nodeVersion: '24',
      matrix: {
        include: [
          { os: 'ubuntu-24.04', node: '22.13.0', pack: true },
          { os: 'ubuntu-24.04', node: '24', pack: false },
          { os: 'windows-latest', node: '22.13.0', pack: false },
          { os: 'windows-latest', node: '24', pack: false },
        ],
      },
      packageScript: '(\nnpm run verify\n)',
      docsScript: '(\nnpm run docs\n)',
      jobs: ['scan', 'checks', 'docs'],
      scanBase: '',
    });
  });

  it('plans a workspaces repo, leaving template packages out', async () => {
    expect(await planOf(workspaces)).toMatchObject({
      detection: { shape: 'workspaces' },
      publishable: ['packages/core'],
      nodeFloor: '24.22.2',
      nodeVersion: '24',
      docsScript: '',
      jobs: ['scan', 'checks'],
    });
  });

  it('follows the inputs', async () => {
    expect(
      await planOf({ 'package.json': library }, push, {
        'package-commands': '["npm run a", "npm run b"]',
        'docs-commands': '[]',
        'node-versions': '["24.1.0", "24.2.0"]',
        os: '["windows-latest"]',
      }),
    ).toMatchObject({
      nodeVersion: '24.2.0',
      matrix: {
        include: [
          { os: 'windows-latest', node: '24.1.0', pack: true },
          { os: 'windows-latest', node: '24.2.0', pack: false },
        ],
      },
      packageScript: '(\nnpm run a\n)\n(\nnpm run b\n)',
      docsScript: '',
      jobs: ['scan', 'checks'],
    });
  });

  it('tests and packs on the floor alone when .nvmrc is of its major', async () => {
    const { matrix, nodeVersion } = await planOf(workspaces);
    expect(matrix.include).toEqual([
      { os: 'ubuntu-24.04', node: '24.22.2', pack: true },
      { os: 'windows-latest', node: '24.22.2', pack: false },
    ]);
    expect(nodeVersion).toBe('24');
  });

  it("checks the tarball on the floor wherever the caller's list has it", async () => {
    const { matrix } = await planOf({ 'package.json': library }, push, {
      ...withDocs,
      'node-versions': '["24", "22.13.0"]',
      os: '["linux"]',
    });
    expect(matrix.include.map((leg) => leg.pack)).toEqual([false, true]);
  });

  it("gives Checks a script even for '[]', so that an empty one is a lost one", async () => {
    const { packageScript } = await planOf({ 'package.json': library }, push, {
      ...withDocs,
      'package-commands': '[]',
    });
    expect(packageScript).toBe(
      'echo "package-commands is empty: nothing to run"',
    );
  });

  it("uses .nvmrc's version where one is enough, and packs nothing private", async () => {
    expect(
      await planOf(
        { 'package.json': { name: 'app', private: true }, '.nvmrc': '24' },
        push,
        { 'node-versions': '["24.1.0", "24.2.0"]', os: '["linux"]' },
      ),
    ).toMatchObject({
      publishable: [],
      nodeFloor: '',
      nodeVersion: '24',
      matrix: { include: [{ pack: false }, { pack: false }] },
    });
  });

  it.each([
    [{ 'package.json': library }, '1.2.3', true],
    [{ 'package.json': library }, '1.2.3-0', false],
    [{ 'package.json': library }, 'core/1.2.3', false],
    [{ 'package.json': { name: 'lib' }, '.nvmrc': '24' }, '1.2.3', false],
    [
      {
        ...workspaces,
        'package.json': {
          ...(workspaces['package.json'] as object),
          scripts: { docs: 'typedoc' },
        },
      },
      'core/1.2.3',
      true,
    ],
  ] satisfies [RepoFiles, string, boolean][])(
    'publishes docs on a release tag of a repo that has them (%#)',
    async (files, tag, publishDocs) => {
      const hasDocs = JSON.stringify(files['package.json']).includes('typedoc');
      const plan = await planOf(
        files,
        { ...push, ref: `refs/tags/${tag}` },
        hasDocs ? withDocs : caller,
      );
      expect(plan.jobs.includes('publish-docs')).toBe(publishDocs);
    },
  );

  it('only scans a release commit, whatever the repo has, and says why', async () => {
    const { findings, plan } = await detect({
      root: await tempRepo({
        ...workspaces,
        'packages/core/package.json': { name: 'core', version: '1.2.3' },
        '.github/workflows/ci.yml': "on: { push: { tags: ['**/*.*.*'] } }",
      }),
      inputs: caller,
      event: push,
      tags: {
        sha: 'abc',
        workflow: 'owner/repo/.github/workflows/ci.yml@refs/heads/main',
        commitOf: (tag) =>
          Promise.resolve(tag === 'core/1.2.3' ? 'abc' : undefined),
      },
    });
    expect(plan?.jobs).toEqual(['scan']);
    expect(findings).toEqual([
      expect.objectContaining({
        level: 'notice',
        message: expect.stringContaining('core/1.2.3') as string,
      }),
    ]);
  });

  it('reports every problem at once', async () => {
    const messages = await errorsOf(
      {
        'package.json': { ...library, engines: { node: 'new' } },
        '.nvmrc': 'latest!',
        '.github/workflows/ci.yml': 'uses: some-owner/gha-workflows/x.yml@main',
      },
      push,
      { 'package-commands': '', 'node-versions': '[]', os: 'linux' },
    );
    expect(messages).toEqual([
      expect.stringContaining('some-owner/gha-workflows'),
      expect.stringContaining('package-commands is required'),
      expect.stringContaining('docs-commands is required'),
      expect.stringContaining('name at least one Node version'),
      expect.stringContaining('os input is not valid JSON'),
      expect.stringContaining('engines.node is not a valid range'),
      expect.stringContaining('.nvmrc names no Node version'),
    ]);
  });

  it('makes no plan on an error, even one its inputs could work around', async () => {
    expect(
      await errorsOf(
        { 'package.json': { name: 'lib', engines: { node: 'new' } } },
        push,
        { 'node-versions': '["24"]' },
      ),
    ).toHaveLength(1);
  });

  it("counts the root's own engines.node in a workspaces repo", async () => {
    const plan = await planOf({
      'package.json': {
        private: true,
        workspaces: ['packages/*'],
        engines: { node: '>=24.5' },
      },
      'packages/core/package.json': { name: 'core' },
    });
    expect(plan.nodeFloor).toBe('24.5.0');
  });

  it('makes no plan on a gha-workflows reference alone', async () => {
    expect(
      await errorsOf({
        'package.json': { name: 'lib' },
        '.nvmrc': '24',
        '.github/workflows/ci.yml': 'uses: some-owner/gha-workflows/x.yml@main',
      }),
    ).toHaveLength(1);
  });

  it('fails when the repo states no Node version', async () => {
    expect(
      await errorsOf({
        'package.json': { name: 'lib' },
        '.github/workflows/ci.yml': 'uses: some-owner/gha-workflows/x.yml@main',
      }),
    ).toEqual([
      expect.stringContaining('some-owner/gha-workflows'),
      expect.stringContaining('No Node version to test'),
    ]);
  });

  it('still plans a run with only warnings', async () => {
    const { findings, plan } = await run({
      'package.json': { name: 'lib' },
      '.nvmrc': '24',
      '.github/workflows/own.yml':
        'jobs: { t: { steps: [{ run: npm test }] } }',
    });
    expect(findings).toHaveLength(1);
    expect(plan).toBeDefined();
  });
});
