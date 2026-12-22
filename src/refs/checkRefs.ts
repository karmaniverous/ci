/**
 * Checks how `ci`'s own workflows and actions refer to each other: only by
 * GitHub's self-repository path (`$/`), which resolves to the running
 * commit, so a run never mixes releases; and only with inputs the target
 * declares. Pure.
 *
 * @module
 */
import { parse } from 'yaml';
import { z } from 'zod';

import { parseOrThrow } from '../actions/parseOrThrow.ts';
import type { Finding } from '../actions/report.ts';
import { legacyReferences, type YamlFile } from '../detect/workflows.ts';

/** The one local path allowed: `ci`'s own caller, in the shape every caller has. */
const selfCaller = {
  file: '.github/workflows/self.yml',
  uses: './.github/workflows/ci.yml',
};

const inputsSchema = z.record(
  z.string(),
  z
    .looseObject({
      required: z.boolean().optional(),
      default: z.unknown().optional(),
    })
    .nullable(),
);

const callSchema = z.looseObject({
  uses: z.string().optional(),
  with: z.record(z.string(), z.unknown()).optional(),
});

/** The parts of a workflow or an action this check reads. */
const fileSchema = z.looseObject({
  // A workflow's triggers: a name, a list of names or a map.
  on: z
    .union([
      z.string(),
      z.array(z.string()),
      z.looseObject({
        workflow_call: z
          .looseObject({ inputs: inputsSchema.optional() })
          .nullish(),
      }),
    ])
    .optional(),
  inputs: inputsSchema.optional(),
  jobs: z
    .record(
      z.string(),
      callSchema.extend({ steps: z.array(callSchema).optional() }),
    )
    .optional(),
  runs: z.looseObject({ steps: z.array(callSchema).optional() }).optional(),
});

type ParsedFile = z.infer<typeof fileSchema>;

/** The inputs a file takes when it is called; `undefined` when it can't be. */
const callableInputs = (
  file: ParsedFile | undefined,
): z.infer<typeof inputsSchema> | undefined => {
  if (file?.runs !== undefined) return file.inputs ?? {};
  if (typeof file?.on !== 'object' || Array.isArray(file.on)) return undefined;
  return 'workflow_call' in file.on
    ? (file.on.workflow_call?.inputs ?? {})
    : undefined;
};

/**
 * Check every reference in `ci`'s own workflows and actions.
 *
 * @param files - The repo's workflow and action files.
 * @returns An error per bad reference.
 * @throws Error naming a file that is not a workflow or an action.
 */
export const checkRefs = (files: readonly YamlFile[]): Finding[] => {
  const byPath = new Map(
    files.map(({ path, text }) => [
      path,
      parseOrThrow(fileSchema, parse(text), path),
    ]),
  );
  const target = (path: string) =>
    byPath.get(path) ??
    byPath.get(`${path}/action.yml`) ??
    byPath.get(`${path}/action.yaml`);

  const problemsWith = (
    file: string,
    uses: string,
    given: readonly string[],
  ): string[] => {
    if (/^karmaniverous\/ci(?:[/@]|$)/i.test(uses))
      return [`refer to this repo as $/, not ${uses}`];
    if (uses.startsWith('./'))
      return file === selfCaller.file && uses === selfCaller.uses
        ? []
        : [`refer to this repo as $/, not ${uses}`];
    if (!uses.startsWith('$/')) return [];
    const inputs = callableInputs(target(uses.slice(2)));
    if (inputs === undefined)
      return [`${uses} is not an action or a reusable workflow in this repo`];
    return [
      ...given
        .filter((name) => !Object.hasOwn(inputs, name))
        .map((name) => `${uses} has no input ${name}`),
      ...Object.entries(inputs)
        .filter(
          ([name, input]) =>
            input?.required === true &&
            input.default === undefined &&
            !given.includes(name),
        )
        .map(([name]) => `${uses} needs the input ${name}`),
    ];
  };

  return [
    ...legacyReferences(files),
    ...[...byPath].flatMap(([path, { jobs, runs }]) =>
      [
        ...Object.values(jobs ?? {}).flatMap((job) => [
          job,
          ...(job.steps ?? []),
        ]),
        ...(runs?.steps ?? []),
      ].flatMap((call) =>
        call.uses === undefined
          ? []
          : problemsWith(path, call.uses, Object.keys(call.with ?? {})).map(
              (message): Finding => ({
                level: 'error',
                message: `${path}: ${message}`,
                file: path,
              }),
            ),
      ),
    ),
  ];
};
