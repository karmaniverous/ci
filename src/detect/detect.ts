/**
 * Detect: checks the caller's inputs against the repo and works out
 * everything else in a run from its `package.json` files, `.nvmrc`,
 * `.github` and the event, with no install. Reads the file system.
 *
 * @module
 */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

import { type Detection, detectRepo } from '@karmaniverous/repo-tools';
import { z } from 'zod';

import type { RunEvent } from '../actions/event.ts';
import { messageOf } from '../actions/messageOf.ts';
import { parseJsonOrThrow } from '../actions/parseOrThrow.ts';
import { type Finding, hasErrors } from '../actions/report.ts';
import { planEvent } from './event.ts';
import {
  docsCommands,
  givenNodeVersions,
  packageCommands,
  type RawInputs,
  type Runner,
  testedRunners,
} from './inputs.ts';
import { type JobId, planJobs } from './jobs.ts';
import {
  lowestVersion,
  nodeFloor,
  nodeVersions,
  nvmrcVersion,
} from './nodeVersions.ts';
import { releaseTagOn, type TagLookup, tagsOf } from './releaseCommit.ts';
import { toScript } from './script.ts';
import {
  duplicateJobs,
  legacyReferences,
  readWorkflowFiles,
} from './workflows.ts';

const manifestSchema = z.looseObject({
  engines: z.looseObject({ node: z.string().optional() }).optional(),
  scripts: z.record(z.string(), z.string()).optional(),
  version: z.string().optional(),
});

/** The script for `'[]'`. Checks fails on an empty one, which is how a lost one arrives. */
const nothingToRun = 'echo "package-commands is empty: nothing to run"';

/** A job matrix, as `strategy.matrix` takes it from `fromJSON`. */
interface Matrix<T> {
  /** One entry per job. */
  include: T[];
}

/** What Detect decides. */
export interface RunPlan {
  /** The repo, as `repo-tools` detects it. */
  detection: Detection;
  /** The directories of the packages that are published. */
  publishable: string[];
  /** The Node floor; empty when no package states one. */
  nodeFloor: string;
  /** The Node version of the jobs that need only one: `.nvmrc`'s, or else the last one Checks tests. */
  nodeVersion: string;
  /** Checks' jobs. The one with `pack` also checks the tarballs. */
  matrix: Matrix<{ os: Runner; node: string; pack: boolean }>;
  /** The package commands, as a Bash script. */
  packageScript: string;
  /** The docs commands, as a Bash script. */
  docsScript: string;
  /** The jobs that must run, and succeed, for the run to pass. */
  jobs: JobId[];
  /** The commit Scan reads from; empty for the full history. */
  scanBase: string;
}

/** What Detect reads. */
export interface DetectInput {
  /** The repo root. */
  root: string;
  /** The workflow's inputs. */
  inputs: RawInputs;
  /** The event that started the run. */
  event: RunEvent;
  /** How to find a release's tag, for a run that leaves a release commit to the tag's own run; every run is a full one when absent. */
  tags?: TagLookup | undefined;
}

const readRepoManifest = async (root: string, dir: string) => {
  const path = join(root, dir, 'package.json');
  return parseJsonOrThrow(manifestSchema, await readFile(path, 'utf8'), path);
};

/** Run a step that may throw, turning what it throws into an error finding. */
const attempt = async <T>(
  findings: Finding[],
  step: () => T | Promise<T>,
): Promise<T | undefined> => {
  try {
    return await step();
  } catch (error) {
    findings.push({ level: 'error', message: messageOf(error) });
    return undefined;
  }
};

/**
 * Plan a run.
 *
 * @param input - The repo, the caller's inputs and the event.
 * @returns Every problem found and, when none is an error, the plan.
 * @throws Error when the repo has no valid `package.json` files to read.
 */
export const detect = async ({
  root,
  inputs,
  event,
  tags,
}: DetectInput): Promise<{ findings: Finding[]; plan?: RunPlan }> => {
  const files = await readWorkflowFiles(root);
  const findings = [...legacyReferences(files), ...duplicateJobs(files)];
  const problems: Finding[] = [];

  const detection = await detectRepo(root);
  const packages = detection.packages.filter((p) => !p.template);
  const manifest = await readRepoManifest(root, '.');
  const checkScript = await attempt(
    problems,
    () => toScript(packageCommands(inputs)) || nothingToRun,
  );
  const docsScript = await attempt(problems, () =>
    toScript(docsCommands(inputs, manifest.scripts?.docs !== undefined)),
  );
  const configured = await attempt(problems, () => givenNodeVersions(inputs));
  const oses = await attempt(problems, () => testedRunners(inputs));

  const dirs = [...new Set(['.', ...packages.map((p) => p.dir)])];
  const manifests = await attempt(problems, () =>
    Promise.all(
      dirs.map(async (dir) => ({
        dir,
        manifest: await readRepoManifest(root, dir),
      })),
    ),
  );
  const floor = await attempt(problems, () =>
    nodeFloor(
      (manifests ?? []).map(({ dir, manifest: { engines } }) => ({
        dir,
        node: engines?.node,
      })),
    ),
  );
  const nvmrc = await attempt(problems, async () => {
    const path = join(root, '.nvmrc');
    return existsSync(path)
      ? nvmrcVersion(await readFile(path, 'utf8'))
      : undefined;
  });
  const versions =
    problems.length > 0
      ? undefined
      : await attempt(problems, () =>
          nodeVersions({ configured, floor, nvmrc }),
        );
  findings.push(...problems);
  if (
    checkScript === undefined ||
    docsScript === undefined ||
    oses === undefined ||
    manifests === undefined ||
    versions === undefined ||
    hasErrors(findings)
  )
    return { findings };

  const { checks, release, scanBase } = planEvent(
    event,
    packages.map((p) => basename(p.dir)),
  );
  const tested = await releaseTagOn({
    event,
    files,
    candidates: tagsOf(
      manifests.map(({ dir, manifest: { version } }) => ({ dir, version })),
    ),
    tags,
  });
  if (tested !== undefined) findings.push(tested.finding);
  // The packages repo-tools' pack check covers.
  const publishable = packages
    .filter((p) => p.kinds.includes('library'))
    .map((p) => p.dir);
  // One tarball is the same everywhere; what can differ is whether the lowest
  // Node a user may have can load it.
  const packs = {
    os: oses[0],
    node: lowestVersion(versions, floor),
  };
  return {
    findings,
    plan: {
      detection,
      publishable,
      nodeFloor: floor ?? '',
      nodeVersion: nvmrc ?? versions[versions.length - 1],
      matrix: {
        include: oses.flatMap((os) =>
          versions.map((node) => ({
            os,
            node,
            pack:
              publishable.length > 0 && os === packs.os && node === packs.node,
          })),
        ),
      },
      packageScript: checkScript,
      docsScript,
      jobs: planJobs({
        checks: checks && tested?.tag === undefined,
        docs: docsScript !== '',
        release,
      }),
      scanBase,
    },
  };
};
