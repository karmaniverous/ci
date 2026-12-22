import { describe, expect, it } from 'vitest';

import { readLimits } from './options.ts';

const read = (inputs: Record<string, string>) =>
  readLimits(
    (name) =>
      ({ limit: '8', 'wait-minutes': '20', 'poll-seconds': '15', ...inputs })[
        name
      ] ?? '',
  );

describe('readLimits', () => {
  it('turns the waits into milliseconds', () => {
    expect(read({})).toEqual({ limit: 8, wait: 1_200_000, poll: 15_000 });
  });

  it.each([
    ['limit', '0'],
    ['limit', '1.5'],
    ['limit', 'many'],
    ['wait-minutes', '-1'],
    ['wait-minutes', ''],
    ['poll-seconds', '0'],
  ])('refuses %s: "%s"', (name, value) => {
    expect(() => read({ [name]: value })).toThrow(`${name} input`);
  });
});
