/**
 * Lists the tags a repo has on GitHub. Runs git against the network.
 *
 * @module
 */
import { retry, type RetryOptions } from './retry.ts';
import { runOrThrow } from './run.ts';

/** A tag and what it names. */
export interface RemoteTag {
  /** The tag. */
  name: string;
  /** Its commit. */
  commit: string;
}

/** Where to list tags. */
export interface TagSource {
  /** GitHub's root, `GITHUB_SERVER_URL`. */
  server: string;
  /** The repo, `owner/name`. */
  repository: string;
  /** A token that can read the repo's contents. */
  token: string;
  /** How a failed attempt is retried. */
  retries?: RetryOptions;
  /** The longest one attempt may take, in milliseconds; 30 seconds by default. */
  timeout?: number;
}

/**
 * Read what `git ls-remote --tags` prints. An annotated tag has two lines:
 * its own object, and then its commit, under the tag's name and `^{}`.
 *
 * @param text - The output.
 * @returns The tags with their commits.
 */
export const parseTags = (text: string): RemoteTag[] => {
  const commits = new Map<string, string>();
  for (const [, commit, name] of text.matchAll(
    /^(\S+)\trefs\/tags\/(.+?)(?:\^\{\})?$/gm,
  ))
    commits.set(name, commit);
  return [...commits].map(([name, commit]) => ({ name, commit }));
};

/**
 * List a repo's tags.
 *
 * @param source - The repo and how to reach it.
 * @returns Every tag with its commit.
 * @throws Error when GitHub refuses, or doesn't answer in time.
 */
export const remoteTags = async ({
  server,
  repository,
  token,
  retries,
  timeout = 30_000,
}: TagSource): Promise<RemoteTag[]> => {
  const login = Buffer.from(`x-access-token:${token}`).toString('base64');
  const key = `http.${server}/.extraheader`;
  return parseTags(
    await retry(
      () =>
        runOrThrow('git', ['ls-remote', '--tags', `${server}/${repository}`], {
          timeout,
          // In the environment, where no process list shows the token.
          env: {
            ...process.env,
            GIT_TERMINAL_PROMPT: '0',
            GIT_CONFIG_COUNT: '2',
            // An empty value drops the header a checkout may have left:
            // GitHub refuses a request with two.
            GIT_CONFIG_KEY_0: key,
            GIT_CONFIG_VALUE_0: '',
            GIT_CONFIG_KEY_1: key,
            GIT_CONFIG_VALUE_1: `AUTHORIZATION: basic ${login}`,
          },
        }),
      retries,
    ),
  );
};
