/**
 * Runs a command and collects its output. Spawns processes.
 *
 * @module
 */
import { spawn } from 'node:child_process';

/** What a command did. */
export interface RunResult {
  /** Its exit code; `null` when a signal ended it. */
  code: number | null;
  /** Its standard output. */
  stdout: string;
  /** Its standard error. */
  stderr: string;
}

/** Options for {@link run}. */
export interface RunOptions {
  /** The working directory. */
  cwd?: string;
  /** The environment; this process's own by default. */
  env?: NodeJS.ProcessEnv;
  /** Run through the shell: needed for npm, a `.cmd` file on Windows. Pass only fixed text. */
  shell?: boolean;
  /** Text for its standard input; none by default. */
  input?: string;
  /** How input and output are encoded; UTF-8 by default. */
  encoding?: BufferEncoding;
  /** The longest it may take, in milliseconds; no limit by default. */
  timeout?: number;
}

/**
 * Run a command to its end.
 *
 * @param command - The command, or the whole command line with `shell`.
 * @param args - Its arguments; none with `shell`.
 * @param options - Working directory, shell, input and encoding.
 * @returns Its exit code and output, whatever the code.
 * @throws Error when it can't be started or takes too long.
 */
export const run = (
  command: string,
  args: readonly string[] = [],
  { input, encoding = 'utf8', timeout, ...options }: RunOptions = {},
): Promise<RunResult> =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      ...options,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const output = { stdout: '', stderr: '' };
    for (const stream of ['stdout', 'stderr'] as const) {
      child[stream].setEncoding(encoding);
      child[stream].on('data', (chunk: string) => {
        output[stream] += chunk;
      });
    }
    const timer =
      timeout === undefined
        ? undefined
        : setTimeout(() => {
            // A command can ignore SIGTERM, and what it started may live on and
            // hold its output open. Either would keep this process running.
            child.kill('SIGKILL');
            child.stdout.destroy();
            child.stderr.destroy();
            reject(
              new Error(
                `${command} took over ${String(timeout / 1_000)} seconds`,
              ),
            );
          }, timeout);
    // A command that exits early closes its input; its exit code says why.
    child.stdin.on('error', () => undefined);
    child.stdin.end(input, encoding);
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(new Error(`Cannot run ${command}`, { cause: error }));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, ...output });
    });
  });

/**
 * Run a command that must succeed.
 *
 * @param command - The command.
 * @param args - Its arguments.
 * @param options - Working directory, shell, input and encoding.
 * @returns Its standard output, trimmed.
 * @throws Error with its standard error when it exits non-zero.
 */
export const runOrThrow = async (
  command: string,
  args: readonly string[] = [],
  options: RunOptions = {},
): Promise<string> => {
  const { code, stdout, stderr } = await run(command, args, options);
  if (code !== 0)
    throw new Error(
      `${[command, ...args].join(' ')} exited ${String(code)}: ${stderr.trim()}`,
    );
  return stdout.trim();
};
