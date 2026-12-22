import { describe, expect, it } from 'vitest';

import type { RunEvent } from '../actions/event.ts';
import { type RepoFiles, useTempRepos } from '../testing/tempRepo.ts';
import { detect, type RunPlan } from './detect.ts';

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

const run = async (files: RepoFiles, event = push, config = '') =>
  detect({ root: await tempRepo(files), config, event });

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
  it('plans a single-package library', async () => {
    expect(
      await planOf({ 'package.json': library, '.nvmrc': '24' }),
    ).toMatchObject({
      detection: { shape: 'root' },
      publishable: ['.'],
      nodeFloor: '22.13.0',
      nodeVersion: '24',
      matrix: {
        include: [
          { os: 'ubuntu-latest', node: '22.13.0' },
          { os: 'ubuntu-latest', node: '24' },
          { os: 'windows-latest', node: '22.13.0' },
          { os: 'windows-latest', node: '24' },
        ],
      },
      extraChecks: { include: [] },
      jobs: ['scan', 'checks', 'pack', 'docs'],
      deploy: 'none',
      scanBase: '',
    });
  });

  it('plans a workspaces repo, leaving template packages out', async () => {
    expect(await planOf(workspaces)).toMatchObject({
      detection: { shape: 'workspaces' },
      publishable: ['packages/core'],
      nodeFloor: '24.22.2',
      nodeVersion: '24',
      jobs: ['scan', 'checks', 'pack'],
    });
  });

  it("follows the repo's ci key", async () => {
    const ci = {
      os: ['windows-latest'],
      nodeVersions: ['24.1.0', '24.2.0'],
      extraChecks: [
        {
          name: 'plugin',
          os: ['ubuntu-latest', 'windows-latest'],
          setupCommands: ['npm run a'],
          commands: ['npm run b', 'npm run c'],
        },
      ],
    };
    const check = {
      name: 'plugin',
      setup: '(\nnpm run a\n)',
      run: '(\nnpm run b\n)\n(\nnpm run c\n)',
    };
    expect(await planOf({ 'package.json': { ...library, ci } })).toMatchObject({
      nodeVersion: '24.2.0',
      matrix: {
        include: [
          { os: 'windows-latest', node: '24.1.0' },
          { os: 'windows-latest', node: '24.2.0' },
        ],
      },
      extraChecks: {
        include: [
          { ...check, os: 'ubuntu-latest' },
          { ...check, os: 'windows-latest' },
        ],
      },
      jobs: ['scan', 'checks', 'pack', 'extra-checks', 'docs'],
    });
  });

  it("uses .nvmrc's version where one is enough, and packs nothing private", async () => {
    expect(
      await planOf({
        'package.json': {
          name: 'app',
          private: true,
          ci: { nodeVersions: ['24.1.0', '24.2.0'] },
        },
        '.nvmrc': '24',
      }),
    ).toMatchObject({
      publishable: [],
      nodeFloor: '',
      nodeVersion: '24',
      jobs: ['scan', 'checks'],
    });
  });

  it('takes a config input instead of the ci key', async () => {
    const plan = await planOf(
      { 'package.json': { ...library, ci: { deploy: 'serverless' } } },
      push,
      '{ "nodeVersions": ["26"], "os": ["ubuntu-latest"] }',
    );
    expect(plan.matrix.include).toEqual([{ os: 'ubuntu-latest', node: '26' }]);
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
      const plan = await planOf(files, { ...push, ref: `refs/tags/${tag}` });
      expect(plan.jobs.includes('publish-docs')).toBe(publishDocs);
    },
  );

  it('reports every problem at once', async () => {
    const messages = await errorsOf({
      'package.json': {
        name: 'lib',
        engines: { node: 'new' },
        ci: { deploy: 'serverless' },
      },
      '.nvmrc': 'latest!',
      '.github/workflows/ci.yml': 'uses: some-owner/gha-workflows/x.yml@main',
    });
    expect(messages).toEqual([
      expect.stringContaining('some-owner/gha-workflows'),
      expect.stringContaining('serverless target is reserved'),
      expect.stringContaining('engines.node is not a valid range'),
      expect.stringContaining('.nvmrc names no Node version'),
    ]);
  });

  it('makes no plan on an error, even one its settings could work around', async () => {
    expect(
      await errorsOf({
        'package.json': {
          name: 'lib',
          engines: { node: 'new' },
          ci: { nodeVersions: ['24'] },
        },
      }),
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
        'package.json': library,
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

  it('fails on a config input that is not JSON', async () => {
    expect(await errorsOf({ 'package.json': library }, push, '{ nope')).toEqual(
      [expect.stringContaining('config input is not valid JSON')],
    );
  });

  it('still plans a run with only warnings', async () => {
    const { findings, plan } = await run({
      'package.json': library,
      '.github/workflows/own.yml':
        'jobs: { t: { steps: [{ run: npm test }] } }',
    });
    expect(findings).toHaveLength(1);
    expect(plan).toBeDefined();
  });
});
