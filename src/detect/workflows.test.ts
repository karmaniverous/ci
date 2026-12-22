import { describe, expect, it } from 'vitest';

import { useTempRepos } from '../testing/tempRepo.ts';
import {
  duplicateJobs,
  legacyReferences,
  readWorkflowFiles,
} from './workflows.ts';

const tempRepo = useTempRepos();
const path = '.github/workflows/own.yml';
const workflow = (run: string) => [
  { path, text: JSON.stringify({ jobs: { build: { steps: [{ run }] } } }) },
];

describe('readWorkflowFiles', () => {
  it('reads workflow and nested action YAML, and nothing else', async () => {
    const root = await tempRepo({
      '.github/workflows/b.yaml': 'b',
      '.github/workflows/a.yml': 'a',
      '.github/workflows/notes.md': '',
      '.github/actions/one/action.yml': 'one',
      '.github/dependabot.yml': '',
    });
    expect(await readWorkflowFiles(root)).toEqual([
      { path: '.github/actions/one/action.yml', text: 'one' },
      { path: '.github/workflows/a.yml', text: 'a' },
      { path: '.github/workflows/b.yaml', text: 'b' },
    ]);
  });

  it('reads nothing from a repo with neither folder', async () => {
    expect(await readWorkflowFiles(await tempRepo())).toEqual([]);
  });

  it('reports a folder it cannot read', async () => {
    const root = await tempRepo({ '.github/workflows': 'a file' });
    await expect(readWorkflowFiles(root)).rejects.toThrow('ENOTDIR');
  });
});

describe('legacyReferences', () => {
  it('reports each reference with its line', () => {
    const text = [
      'jobs:',
      '  a:',
      '    uses: some-owner/gha-workflows/.github/workflows/x.yml@main',
    ].join('\n');
    expect(legacyReferences([{ path, text }])).toEqual([
      expect.objectContaining({
        level: 'error',
        file: path,
        line: 3,
      }),
    ]);
  });

  it.each(['# replaces gha-workflows', 'uses: a/my-gha-workflows/x@v1'])(
    'leaves "%s" alone',
    (text) => {
      expect(legacyReferences([{ path, text }])).toEqual([]);
    },
  );
});

describe('duplicateJobs', () => {
  it.each([
    'npm test',
    'npm t',
    'npm run test -- --coverage',
    'npm run verify',
    'npx repo-tools pack-check',
    'npm ci\nnpm pack --dry-run',
  ])('warns about "%s"', (run) => {
    expect(duplicateJobs(workflow(run))).toEqual([
      expect.objectContaining({
        level: 'warning',
        message: expect.stringContaining('job build runs') as string,
      }),
    ]);
  });

  it.each(['npm run test:integration', 'npm run verify:repo', 'npm ci'])(
    'leaves "%s" alone',
    (run) => {
      expect(duplicateJobs(workflow(run))).toEqual([]);
    },
  );

  it('leaves a job with no steps, and an action, alone', () => {
    expect(
      duplicateJobs([
        {
          path,
          text: 'jobs: { ci: { uses: a/b/.github/workflows/c.yml@v1 } }',
        },
        { path, text: 'on: push' },
        { path: '.github/actions/a/action.yml', text: 'runs: npm test' },
      ]),
    ).toEqual([]);
  });

  it('leaves the file repo-tools writes, and ci keeps its own workflow in, alone', () => {
    const [{ text }] = workflow('npm run verify');
    expect(duplicateJobs([{ path: '.github/workflows/ci.yml', text }])).toEqual(
      [],
    );
  });

  it('warns about a file it cannot read', () => {
    expect(duplicateJobs([{ path, text: 'jobs: [' }])).toEqual([
      expect.objectContaining({
        level: 'warning',
        message: `${path}: not a workflow this check can read`,
      }),
    ]);
  });
});
