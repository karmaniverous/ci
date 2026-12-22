import { describe, expect, it } from 'vitest';

import { git, useGitRepos } from '../testing/gitRepo.ts';
import { useTempRepos } from '../testing/tempRepo.ts';
import { majorTagOf, moveMajorTag } from './majorTag.ts';

const tempRepo = useTempRepos();
const gitRepo = useGitRepos(tempRepo);

describe('majorTagOf', () => {
  it('names the major', () => {
    expect(majorTagOf('12.3.4')).toBe('v12');
  });

  it.each(['1.0.0-0', 'v1.0.0', '1.0', '1.0.0+build', 'main', ''])(
    'refuses "%s"',
    (version) => {
      expect(() => majorTagOf(version)).toThrow('is not a release');
    },
  );
});

describe('moveMajorTag', () => {
  /** A repo with the releases 1.0.0 and 1.1.0, each on a commit of its own, and a clone from before the second. */
  const released = async () => {
    const origin = await gitRepo();
    await git(origin, 'tag', '-a', '1.0.0', '-m', 'one');
    const first = await git(origin, 'rev-parse', 'HEAD');
    const clone = await tempRepo();
    await git(clone, 'clone', '--no-tags', origin, '.');
    await git(origin, 'commit', '--allow-empty', '-m', 'two');
    // A lightweight tag; release-it's own are annotated.
    await git(origin, 'tag', '1.1.0');
    const second = await git(origin, 'rev-parse', 'HEAD');
    return { origin, clone, first, second };
  };

  it('creates the major tag, moves it to a newer release and back', async () => {
    const { origin, clone, first, second } = await released();
    for (const [version, commit] of [
      ['1.0.0', first],
      ['1.1.0', second],
      ['1.0.0', first],
    ]) {
      expect(await moveMajorTag(clone, version)).toEqual({ tag: 'v1', commit });
      expect(await git(origin, 'rev-parse', 'refs/tags/v1')).toBe(commit);
    }
  });

  it('fails, and moves nothing, when the release was never pushed', async () => {
    const { origin, clone } = await released();
    await git(clone, 'tag', '1.2.0');
    await expect(moveMajorTag(clone, '1.2.0')).rejects.toThrow(
      'origin has no tag 1.2.0',
    );
    expect(await git(origin, 'tag', '--list', 'v1')).toBe('');
  });

  it('pushes no other tag, whatever git is set to', async () => {
    const { origin, clone } = await released();
    await git(clone, 'config', 'push.followTags', 'true');
    await git(clone, 'tag', '-a', '1.0.5', '-m', 'mine');
    await moveMajorTag(clone, '1.1.0');
    expect(await git(origin, 'tag', '--list', '1.0.5')).toBe('');
  });
});
