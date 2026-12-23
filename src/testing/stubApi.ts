/**
 * Test helper: stands in for GitHub's API on a local port, for a test that
 * runs an action's bundle, and stops after each test. Opens sockets.
 *
 * @module
 */
import { createServer } from 'node:http';

import { afterEach } from 'vitest';

/** A running stand-in. */
export interface StubApi {
  /** Its root, for `GITHUB_API_URL`. */
  url: string;
  /** What it was asked: each path with its `authorization` header. */
  requests: string[];
}

/**
 * Register cleanup for the calling test file and return a function that
 * starts a stand-in.
 *
 * @returns A function that takes what to answer for a path, `undefined` for a 404.
 */
export const useStubApi = (): ((
  answer: (path: string) => object | undefined,
) => Promise<StubApi>) => {
  const servers: ReturnType<typeof createServer>[] = [];
  afterEach(() => {
    for (const server of servers.splice(0)) server.close();
  });
  return async (answer) => {
    const requests: string[] = [];
    const server = createServer(({ url = '', headers }, response) => {
      requests.push(`${url} ${headers.authorization ?? ''}`);
      const body = answer(url);
      response.statusCode = body === undefined ? 404 : 200;
      response.end(JSON.stringify(body ?? {}));
    });
    servers.push(server);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
    const address = server.address();
    if (typeof address !== 'object' || address === null)
      throw new Error('no address');
    return { requests, url: `http://127.0.0.1:${String(address.port)}` };
  };
};
