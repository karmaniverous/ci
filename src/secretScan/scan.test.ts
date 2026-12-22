import { chmod, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { git, useGitRepos } from '../testing/gitRepo.ts';
import { useTempRepos } from '../testing/tempRepo.ts';
import { defaultExcludes, excludePatterns } from './excludes.ts';
import { extractMerges } from './mergeScan.ts';
import { scanSecrets } from './scan.ts';

const tempRepo = useTempRepos();

const gitRepo = useGitRepos(tempRepo);

const options = async (root: string) => ({
  command: 'no-such-scanner',
  root,
  base: '',
  excludeFile: '.trufflehog-exclude',
  scratch: await tempRepo(),
});

describe('scanSecrets', () => {
  it('refuses a shallow checkout', async () => {
    const origin = await gitRepo();
    await git(origin, 'commit', '--allow-empty', '-m', 'two');
    const root = await tempRepo();
    await git(root, 'clone', '--depth=1', `file://${origin}`, 'shallow');
    await expect(
      scanSecrets(await options(join(root, 'shallow'))),
    ).rejects.toThrow('shallow');
  });

  it('refuses a base commit the checkout lacks', async () => {
    const base = '0123456789012345678901234567890123456789';
    await expect(
      scanSecrets({ ...(await options(await gitRepo())), base }),
    ).rejects.toThrow(`The base commit ${base} is not in the checkout`);
  });

  // A stand-in scanner is a shell script; scripts/secret-scan-e2e.ts runs the
  // real one on both OSes.
  describe.skipIf(process.platform === 'win32')('with a scanner', () => {
    const scanner = async (body: string) => {
      const dir = await tempRepo({ scanner: `#!/bin/sh\n${body}\n` });
      const command = join(dir, 'scanner');
      await chmod(command, 0o755);
      return { command, args: join(dir, 'args') };
    };

    it("reports what a merge added under the merge's commit", async () => {
      const root = await gitRepo();
      const base = await git(root, 'rev-parse', 'HEAD');
      await git(root, 'checkout', '-b', 'side');
      await git(root, 'commit', '--allow-empty', '-m', 'side');
      await git(root, 'checkout', '-b', 'other', base);
      await git(root, 'merge', '--no-ff', '--no-commit', 'side');
      await writeFile(join(root, 'slipped.txt'), 'x');
      await git(root, 'add', '.');
      await git(root, 'commit', '-m', 'merge');
      const result = JSON.stringify({
        DetectorName: 'Test',
        Verified: true,
        SourceMetadata: { Data: { Filesystem: { file: 'slipped.txt' } } },
      });
      const { command } = await scanner(
        `[ "$1" = filesystem ] && [ "$(ls)" = slipped.txt ] && echo '${result}'; exit 0`,
      );
      expect(await scanSecrets({ ...(await options(root)), command })).toEqual([
        expect.objectContaining({
          file: 'slipped.txt',
          commit: await git(root, 'rev-parse', 'HEAD'),
        }),
      ]);
    });

    it('passes the range and the excludes', async () => {
      const root = await gitRepo({ '.trufflehog-exclude': '^fixtures/\n' });
      const { command, args } = await scanner(
        'printf "%s\\n" "$@" > "$(dirname "$0")/args"',
      );
      const base = await git(root, 'rev-parse', 'HEAD');
      const given = await options(root);
      const lines: string[] = [];
      expect(
        await scanSecrets({
          ...given,
          command,
          base,
          log: (line) => lines.push(line),
        }),
      ).toEqual([]);
      const passed = (await readFile(args, 'utf8')).trim().split('\n');
      expect(passed).toContain(`--since-commit=${base}`);
      expect(passed).toContain('--branch=HEAD');
      expect(passed).toContain('--fail-on-scan-errors');
      const excludes = passed
        .find((a) => a.startsWith('--exclude-paths='))
        ?.replace('--exclude-paths=', '');
      expect(await readFile(excludes ?? '', 'utf8')).toBe(
        [...defaultExcludes, '^fixtures/', ''].join('\n'),
      );
      expect(lines.join()).toContain(`${base}..HEAD`);
    });

    it('fails when the scan does not finish', async () => {
      const { command } = await scanner('echo broken >&2; exit 1');
      await expect(
        scanSecrets({ ...(await options(await gitRepo())), command }),
      ).rejects.toThrow('TruffleHog exited 1: broken');
    });
  });
});

describe('extractMerges', () => {
  /** A repo whose merge resolves a conflict, adds a file and drops one; resolves to its root and the commit before the branch. */
  const merged = async () => {
    const root = await gitRepo({ 'gone.txt': 'x' });
    const base = await git(root, 'rev-parse', 'HEAD');
    const write = (file: string, text: string) =>
      writeFile(join(root, file), text);
    await git(root, 'checkout', '-b', 'topic');
    await write('a.txt', 'topic');
    await write('topic.txt', 'topic');
    await git(root, 'add', '.');
    await git(root, 'commit', '-m', 'topic');
    await git(root, 'checkout', '-b', 'other', base);
    await write('a.txt', 'other');
    await git(root, 'commit', '-a', '-m', 'other');
    await expect(git(root, 'merge', 'topic')).rejects.toThrow('exited 1');
    await write('a.txt', 'resolved');
    await write(':(odd) name.txt', 'slipped in');
    await git(root, 'rm', 'gone.txt');
    await git(root, 'add', '.');
    await git(root, 'commit', '-m', 'merge');
    return { root, base };
  };

  it.each(['its base', 'the full history'])(
    'writes out what a merge changed itself, from %s',
    async (from) => {
      const { root, base } = await merged();
      const [content, ...rest] = await extractMerges(
        root,
        from === 'its base' ? base : '',
        await tempRepo(),
      );
      expect(rest).toEqual([]);
      expect(content.commit).toBe(await git(root, 'rev-parse', 'HEAD'));
      expect((await readdir(content.dir)).sort()).toEqual([
        ':(odd) name.txt',
        'a.txt',
      ]);
      expect(await readFile(join(content.dir, 'a.txt'), 'utf8')).toBe(
        'resolved',
      );
      expect(await git(root, 'status', '--porcelain')).toBe('');
    },
  );

  it('finds nothing in a clean merge, or one before the base', async () => {
    const { root } = await merged();
    const base = await git(root, 'rev-parse', 'HEAD');
    await git(root, 'checkout', '-b', 'side');
    await git(root, 'commit', '--allow-empty', '-m', 'side');
    await git(root, 'checkout', 'other');
    await git(root, 'merge', '--no-ff', 'side', '-m', 'clean');
    expect(await extractMerges(root, base, await tempRepo())).toEqual([]);
  });

  it('finds nothing in a merge that only deletes', async () => {
    const root = await gitRepo({ 'gone.txt': 'x' });
    const base = await git(root, 'rev-parse', 'HEAD');
    await git(root, 'checkout', '-b', 'side');
    await git(root, 'commit', '--allow-empty', '-m', 'side');
    await git(root, 'checkout', '-b', 'other', base);
    await git(root, 'merge', '--no-ff', '--no-commit', 'side');
    await git(root, 'rm', 'gone.txt');
    await git(root, 'commit', '-m', 'merge');
    expect(await extractMerges(root, base, await tempRepo())).toEqual([]);
  });
});

describe('excludePatterns', () => {
  it('adds the lines of the repo file that are patterns', async () => {
    const root = await tempRepo({
      excludes: '# why\r\n\r\n ^a$ \r\n^b$\r\n',
    });
    expect(await excludePatterns(join(root, 'excludes'))).toEqual([
      ...defaultExcludes,
      '^a$',
      '^b$',
    ]);
  });

  it('excludes the generated files and not their neighbours', () => {
    const excluded = (path: string) =>
      defaultExcludes.some((p) => new RegExp(p).test(path));
    expect(excluded('packages/a/package-lock.json')).toBe(true);
    expect(excluded('docs/assets/search.js')).toBe(true);
    expect(excluded('package.json')).toBe(false);
    expect(excluded('src/search.js')).toBe(false);
  });
});
