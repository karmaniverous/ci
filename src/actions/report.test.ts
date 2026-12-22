import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { messageOf } from './messageOf.ts';
import { report } from './report.ts';
import { runAction } from './runAction.ts';

const written: string[] = [];
const exitCode = process.exitCode;

beforeEach(() => {
  written.length = 0;
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
    written.push(String(chunk));
    return true;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  process.exitCode = exitCode;
});

describe('report', () => {
  it('annotates the run and passes with no error', () => {
    report([{ level: 'warning', message: 'careful', file: 'a.yml', line: 3 }]);
    expect(written.join('')).toMatch(/^::warning file=a\.yml,line=3::careful/);
    expect(process.exitCode).toBe(exitCode);
  });

  it('fails the step on an error', () => {
    report([{ level: 'error', message: 'broken' }]);
    expect(written.join('')).toMatch(/^::error::broken/);
    expect(process.exitCode).toBe(1);
  });
});

describe('runAction', () => {
  it('turns a throw into a failed step', async () => {
    await runAction(() =>
      Promise.reject(new Error('outer', { cause: new Error('inner') })),
    );
    expect(written.join('')).toMatch(/^::error::outer: inner/);
    expect(process.exitCode).toBe(1);
  });
});

describe('messageOf', () => {
  it('describes anything thrown', () => {
    expect(messageOf('text')).toBe('text');
  });
});
