import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { useTempRepos } from '../testing/tempRepo.ts';
import { findBash } from './bash.ts';
import { runOrThrow } from './run.ts';

const tempRepo = useTempRepos();

const execPath = 'mingw64/libexec/git-core';

describe('findBash', () => {
  it("finds Git's Bash on Windows", async () => {
    const git = await tempRepo({ 'bin/bash.exe': '' });
    expect(
      await findBash('win32', () => Promise.resolve(join(git, execPath))),
    ).toBe(join(git, 'bin', 'bash.exe'));
  });

  it("takes the path's Bash when Git has none", async () => {
    const git = await tempRepo({});
    expect(
      await findBash('win32', () => Promise.resolve(join(git, execPath))),
    ).toBe('bash');
  });

  it("takes the path's Bash when there is no Git", async () => {
    expect(
      await findBash('win32', () => Promise.reject(new Error('no git'))),
    ).toBe('bash');
  });

  it("takes the path's Bash elsewhere", async () => {
    const git = await tempRepo({ 'bin/bash.exe': '' });
    expect(
      await findBash('linux', () => Promise.resolve(join(git, execPath))),
    ).toBe('bash');
  });

  it.runIf(process.platform === 'win32')(
    "is Git's own on this machine, not WSL's",
    async () => {
      const bash = await findBash();
      expect(bash).toMatch(/bin\\bash\.exe$/);
      expect(await runOrThrow(bash, ['-c', 'uname -s'])).toMatch(
        /^MINGW|^MSYS/,
      );
    },
  );
});
