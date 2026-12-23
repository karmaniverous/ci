/**
 * Test helper: a local HTTP server that stands in for GitHub and stops after
 * each test. Opens sockets.
 *
 * @module
 */
import { createServer, type RequestListener } from 'node:http';

import { afterEach } from 'vitest';

/**
 * Register cleanup for the calling test file and return a function that
 * starts a server.
 *
 * @returns A function that takes what answers each request and resolves to the server's URL.
 */
export const useStubServers = (): ((
  answer: RequestListener,
) => Promise<string>) => {
  const servers: ReturnType<typeof createServer>[] = [];
  afterEach(() => {
    for (const server of servers.splice(0)) {
      server.close();
      server.closeAllConnections();
    }
  });
  return async (answer) => {
    const server = createServer(answer);
    servers.push(server);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
    const address = server.address();
    if (typeof address !== 'object' || address === null)
      throw new Error('no address');
    return `http://127.0.0.1:${String(address.port)}`;
  };
};
