import { describe, expect, it } from 'vitest';

import { run } from '../tools/run.ts';
import { toScript } from './script.ts';

/** Run a script as GitHub's `shell: bash` does. */
const bash = (commands: string[]) =>
  run('bash', ['--noprofile', '--norc', '-eo', 'pipefail'], {
    input: toScript(commands),
  });

describe('toScript', () => {
  it.each([
    ['a failing command', ['false', 'echo ran']],
    ['a failing first half of an && list', ['false && true', 'echo ran']],
    ['a failure inside a command', ['false; true', 'echo ran']],
    ['a failure before a comment', ['false # why', 'echo ran']],
  ])('stops at %s', async (_, commands) => {
    expect(await bash(commands)).toMatchObject({ code: 1, stdout: '' });
  });

  it('runs every command, each from the same directory', async () => {
    expect(
      await bash(['cd / && echo one', 'echo two; exit 0', 'echo "$OLDPWD-"']),
    ).toMatchObject({
      code: 0,
      stdout: expect.stringMatching(/^one\ntwo\n/) as string,
    });
  });

  it('is empty when there are no commands', () => {
    expect(toScript([])).toBe('');
  });
});
