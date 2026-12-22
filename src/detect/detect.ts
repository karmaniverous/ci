/**
 * Detect: works out everything else in a run from the repo's `package.json`
 * files, `.nvmrc`, `.github` and the event, with no install. Reads the file
 * system.
 *
 * @module
 */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

import { type Detection, detectRepo } from '@karmaniverous/repo-tools';
import { z } from 'zod';

import { messageOf } from '../actions/messageOf.ts';
import { parseJsonOrThrow, parseOrThrow } from '../actions/parseOrThrow.ts';
import { type Finding, hasErrors } from '../actions/report.ts';
import {
  type CiConfig,
  ciConfigSchema,
  type ExtraCheck,
  type Os,
} from './config.ts';
import { planEvent, type RunEvent } from './event.ts';
import { nodeFloor, nodeVersions, nvmrcVersion } from './nodeVersions.ts';
import {
  duplicateJobs,
  legacyReferences,
  readWorkflowFiles,
} from './workflows.ts';

const manifestSchema = z.looseObject({
  ci: z.unknown().optional(),
  engines: z.looseObject({ node: z.string().optional() }).optional(),
  scripts: z.record(z.string(), z.string()).optional(),
});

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
  /** Checks' jobs. */
  matrix: Matrix<{ os: Os; node: string }>;
  /** Extra checks' jobs: one per check and OS. */
  extraChecks: Matrix<Omit<ExtraCheck, 'os'> & { os: Os }>;
  /** Whether anything but Scan runs. */
  checks: boolean;
  /** Whether the repo has a docs site. */
  docs: boolean;
  /** Whether this run publishes it. */
  publishDocs: boolean;
  /** The deploy target. */
  deploy: CiConfig['deploy'];
  /** The commit Scan reads from; empty for the full history. */
  scanBase: string;
}

/** What Detect reads. */
export interface DetectInput {
  /** The repo root. */
  root: string;
  /** The config, as JSON; the root `package.json`'s `ci` key when empty. */
  config: string;
  /** The event that started the run. */
  event: RunEvent;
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
 * @param input - The repo, its config and the event.
 * @returns Every problem found and, when none is an error, the plan.
 * @throws Error when the repo has no valid `package.json` files to read.
 */
export const detect = async ({
  root,
  config,
  event,
}: DetectInput): Promise<{ findings: Finding[]; plan?: RunPlan }> => {
  const files = await readWorkflowFiles(root);
  const findings = [...legacyReferences(files), ...duplicateJobs(files)];
  const problems: Finding[] = [];

  const detection = await detectRepo(root);
  const packages = detection.packages.filter((p) => !p.template);
  const manifest = await readRepoManifest(root, '.');
  const settings = await attempt(problems, () =>
    config === ''
      ? parseOrThrow(ciConfigSchema, manifest.ci ?? {}, 'package.json ci key')
      : parseJsonOrThrow(ciConfigSchema, config, 'config input'),
  );

  const engineDirs = [...new Set(['.', ...packages.map((p) => p.dir)])];
  const floor = await attempt(problems, async () =>
    nodeFloor(
      await Promise.all(
        engineDirs.map(async (dir) => ({
          dir,
          node: (await readRepoManifest(root, dir)).engines?.node,
        })),
      ),
    ),
  );
  const nvmrc = await attempt(problems, async () => {
    const path = join(root, '.nvmrc');
    return existsSync(path)
      ? nvmrcVersion(await readFile(path, 'utf8'))
      : undefined;
  });
  const versions =
    settings === undefined || problems.length > 0
      ? undefined
      : await attempt(problems, () =>
          nodeVersions({ configured: settings.nodeVersions, floor, nvmrc }),
        );
  findings.push(...problems);
  if (settings === undefined || versions === undefined || hasErrors(findings))
    return { findings };

  const { checks, release, scanBase } = planEvent(
    event,
    packages.map((p) => basename(p.dir)),
  );
  const docs = Object.hasOwn(manifest.scripts ?? {}, 'docs');
  return {
    findings,
    plan: {
      detection,
      // The packages repo-tools' pack check covers.
      publishable: packages
        .filter((p) => p.kinds.includes('library'))
        .map((p) => p.dir),
      nodeFloor: floor ?? '',
      matrix: {
        include: settings.os.flatMap((os) =>
          versions.map((node) => ({ os, node })),
        ),
      },
      extraChecks: {
        include: settings.extraChecks.flatMap(({ os, ...check }) =>
          os.map((o) => ({ ...check, os: o })),
        ),
      },
      checks,
      docs,
      publishDocs: docs && release,
      deploy: settings.deploy,
      scanBase,
    },
  };
};
