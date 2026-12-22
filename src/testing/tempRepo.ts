/**
 * Test helper: writes throwaway repos of files into fresh temp directories
 * and removes them after each test; touches the file system.
 *
 * @module
 */
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach } from 'vitest';

/** File contents by repo-relative path; objects are written as JSON. */
export type RepoFiles = Record<string, string | object>;

/**
 * Register cleanup for the calling test file and return a function that
 * writes `files` into a new temp directory.
 *
 * @returns A function that writes a repo and resolves to its root.
 */
export const useTempRepos = (): ((files?: RepoFiles) => Promise<string>) => {
  const roots: string[] = [];
  afterEach(async () => {
    await Promise.all(
      roots.splice(0).map((r) => rm(r, { recursive: true, force: true })),
    );
  });
  return async (files = {}) => {
    const root = await mkdtemp(join(tmpdir(), 'ci-test-'));
    roots.push(root);
    for (const [path, content] of Object.entries(files)) {
      const target = join(root, path);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(
        target,
        typeof content === 'string' ? content : JSON.stringify(content),
      );
    }
    return root;
  };
};
