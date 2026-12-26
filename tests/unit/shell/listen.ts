/** Runs an Express app on 127.0.0.1 for one test and hands over its address. */
import type { AddressInfo } from 'node:net';
import { createServer } from 'node:http';
import type { Express } from 'express';

export async function listening(app: Express, use: (origin: string) => Promise<void>): Promise<void> {
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    // SAFETY: a server that listens on a port has an `AddressInfo`, a string is for a pipe.
    const { port } = server.address() as AddressInfo;
    await use(`http://127.0.0.1:${port}`);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}
