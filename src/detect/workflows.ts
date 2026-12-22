/**
 * Checks a repo's own workflows and actions: a reference to a
 * `gha-workflows` repo is an error, and a workflow that runs what `ci`
 * already runs is a warning. Reads `.github`.
 *
 * @module
 */
import { readdir, readFile } from 'node:fs/promises';
import { join, sep } from 'node:path';

import { parse } from 'yaml';
import { z } from 'zod';

import type { Finding } from '../actions/report.ts';

/** One YAML file under `.github/workflows` or `.github/actions`. */
export interface YamlFile {
  /** Its path relative to the repo root, with `/` separators. */
  path: string;
  /** Its text. */
  text: string;
}

const dirs = ['.github/workflows', '.github/actions'];

/** Whether a directory listing failed only because the directory isn't there. */
const isMissing = (error: unknown) =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT';

/**
 * Read a repo's workflow and action YAML files.
 *
 * @param root - The repo root.
 * @returns The files, sorted by path.
 */
export const readWorkflowFiles = async (root: string): Promise<YamlFile[]> => {
  const paths: string[] = [];
  for (const dir of dirs)
    try {
      const entries = await readdir(join(root, dir), { recursive: true });
      paths.push(
        ...entries
          .filter((e) => /\.ya?ml$/.test(e))
          .map((e) => `${dir}/${e.split(sep).join('/')}`),
      );
    } catch (error) {
      if (!isMissing(error)) throw error;
    }
  return Promise.all(
    paths.sort().map(async (path) => ({
      path,
      text: await readFile(join(root, path), 'utf8'),
    })),
  );
};

/** An `<owner>/gha-workflows` reference. */
const legacyPattern = /[\w.-]+\/gha-workflows\b/;

/**
 * Every line that references a `gha-workflows` repo.
 *
 * @param files - The repo's workflow and action files.
 * @returns An error per line.
 */
export const legacyReferences = (files: readonly YamlFile[]): Finding[] =>
  files.flatMap(({ path, text }) =>
    text.split('\n').flatMap((content, i): Finding[] => {
      const [reference] = legacyPattern.exec(content) ?? [];
      return reference === undefined
        ? []
        : [
            {
              level: 'error',
              message: `${path} references ${reference}; this workflow replaces it, so remove the reference`,
              file: path,
              line: i + 1,
            },
          ];
    }),
  );

const workflowSchema = z.looseObject({
  jobs: z
    .record(
      z.string(),
      z.looseObject({
        steps: z
          .array(z.looseObject({ run: z.string().optional() }))
          .optional(),
      }),
    )
    .optional(),
});

/** The caller, which `repo-tools` writes; in `ci` itself, the workflow it calls. */
const callerPath = '.github/workflows/ci.yml';

/** The commands `ci` already runs: the tests, the shared gates and the pack check. */
const duplicatePattern =
  /\bnpm (?:test|t|tst|pack|run(?:-script)? (?:test|verify))(?![\w:-])|\brepo-tools (?:verify|pack-check)\b/;

/**
 * Each job of the repo's own workflows, the caller aside, that runs what `ci` already runs.
 *
 * @param files - The repo's workflow and action files.
 * @returns A warning per job, and one per workflow that can't be read.
 */
export const duplicateJobs = (files: readonly YamlFile[]): Finding[] =>
  files
    .filter(
      ({ path }) =>
        path.startsWith('.github/workflows/') && path !== callerPath,
    )
    .flatMap(({ path, text }): Finding[] => {
      const warn = (message: string): Finding => ({
        level: 'warning',
        message: `${path}: ${message}`,
        file: path,
      });
      let workflow: z.infer<typeof workflowSchema>;
      try {
        workflow = workflowSchema.parse(parse(text));
      } catch {
        return [warn('not a workflow this check can read')];
      }
      return Object.entries(workflow.jobs ?? {}).flatMap(([id, { steps }]) => {
        const command = (steps ?? [])
          .map(({ run }) => duplicatePattern.exec(run ?? '')?.[0])
          .find((c) => c !== undefined);
        return command === undefined
          ? []
          : [
              warn(
                `job ${id} runs "${command}", which ci already runs; remove it, or make what it adds an extra check (ci.extraChecks)`,
              ),
            ];
      });
    });
