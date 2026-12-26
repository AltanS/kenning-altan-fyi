/** Serves the built page and the model packs on 127.0.0.1, with the headers the app is meant to have. */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';

const TYPES = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript'],
  ['.css', 'text/css'],
  ['.json', 'application/json'],
  ['.wasm', 'application/wasm'],
]);

const HEADERS = {
  'Document-Isolation-Policy': 'isolate-and-credentialless',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:",
};

/** null: the path leaves its folder or names no file. */
function fileOf(root: string, path: string): string | null {
  const file = resolve(join(root, path));
  if (!file.startsWith(`${resolve(root)}${sep}`)) return null;
  return existsSync(file) && statSync(file).isFile() ? file : null;
}

export interface GateServer {
  url: string;
  close(): Promise<void>;
}

/** Port 0 means any free one, so the port is read back. */
function boundPort(address: ReturnType<Server['address']>): number {
  if (!(address instanceof Object)) throw new Error('The server has no port.');
  return address.port;
}

export async function serve(opts: { page: string; packs: string; port: number }): Promise<GateServer> {
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://127.0.0.1');
    const isPack = pathname.startsWith('/packs/');
    const name =
      isPack ? pathname.slice('/packs/'.length)
      : pathname === '/' ? 'index.html'
      : pathname;
    const file = fileOf(isPack ? opts.packs : opts.page, name);
    if (file === null) {
      response.writeHead(404, HEADERS).end('not found');
      return;
    }
    const size = statSync(file).size;
    const headers = {
      ...HEADERS,
      'Content-Type': TYPES.get(extname(file)) ?? 'application/octet-stream',
      'Accept-Ranges': 'bytes',
      'Cache-Control': file.endsWith('manifest.json') ? 'no-cache' : 'no-store',
    };
    const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? '');
    const from = range ? Number(range[1]) : 0;
    const to = range?.[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (range && from >= size) {
      response.writeHead(416, { ...headers, 'Content-Range': `bytes */${size}` }).end();
      return;
    }
    response.writeHead(range ? 206 : 200, {
      ...headers,
      'Content-Length': to - from + 1,
      ...(range && { 'Content-Range': `bytes ${from}-${to}/${size}` }),
    });
    const stream = createReadStream(file, { start: from, end: to });
    stream.on('error', () => response.destroy());
    response.on('close', () => stream.destroy());
    stream.pipe(response);
  });
  await new Promise<void>((ready, failed) => {
    server.once('error', failed);
    server.listen(opts.port, '127.0.0.1', ready);
  });
  return {
    url: `http://127.0.0.1:${boundPort(server.address())}/`,
    close: () =>
      new Promise((done) => {
        server.close(() => done());
        server.closeAllConnections();
      }),
  };
}
