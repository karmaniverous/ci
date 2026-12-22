import { describe, expect, it } from 'vitest';

import { BASH_ARGS, findBash } from '../tools/bash.ts';
import { run } from '../tools/run.ts';
import { toScript } from './script.ts';

/** Run a script as GitHub's `shell: bash` does. */
const bash = async (commands: string[]) =>
  run(await findBash(), BASH_ARGS, {
    input: toScript(commands),
  });

describe('toScript', () => {
  it.each([
    ['a failing command', ['echo first', 'false', 'echo ran']],
    [
      'a failing first half of an && list',
      ['echo first', 'false && true', 'echo ran'],
    ],
    ['a failure inside a command', ['echo first', 'false; true', 'echo ran']],
    ['a failure before a comment', ['echo first', 'false # why', 'echo ran']],
  ])('stops at %s', async (_, commands) => {
    expect(await bash(commands)).toMatchObject({
      code: 1,
      stdout: 'first\n',
    });
  });

  it('runs every command, each from the same directory', async () => {
    expect(
      await bash([
        'cd / && pwd',
        'echo two; exit 0',
        '[ "$PWD" != / ] && echo back',
      ]),
    ).toMatchObject({ code: 0, stdout: '/\ntwo\nback\n' });
  });

  it('is empty when there are no commands', () => {
    expect(toScript([])).toBe('');
  });
});
