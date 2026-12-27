/**
 * A small Chrome client over the DevTools protocol, enough for one page: start, evaluate, end. The repository has no
 * browser driver and gets none.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';

const START_TIMEOUT_MS = 30_000;
const STOP_TIMEOUT_MS = 10_000;

const messageSchema = z.object({
  id: z.number().optional(),
  method: z.string().optional(),
  params: z.json().optional(),
  result: z.json().optional(),
  error: z.object({ message: z.string() }).optional(),
});
type Json = z.infer<ReturnType<typeof z.json>>;

const consoleSchema = z.object({ args: z.array(z.object({ value: z.json().optional() })) });
const evaluationSchema = z.object({
  result: z.object({ value: z.json().optional() }),
  exceptionDetails: z.object({ exception: z.object({ description: z.string().optional() }).optional() }).optional(),
});
const targetsSchema = z.array(z.object({ type: z.string(), webSocketDebuggerUrl: z.string().optional() }));

export interface Page {
  /** The value of the expression, a promise is awaited. Throws what the page threw. */
  evaluate(expression: string): Promise<Json | undefined>;
}

export interface Chrome {
  page: Page;
  /** The process of the browser. Its children hold the rest of its memory. */
  pid: number;
  close(): Promise<void>;
}

async function until<Value>(read: () => Promise<Value | null>, what: string): Promise<Value> {
  const end = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < end) {
    const value = await read();
    if (value !== null) return value;
    await sleep(200);
  }
  throw new Error(`Chrome: no ${what} within ${START_TIMEOUT_MS / 1000} seconds.`);
}

async function connect(address: string, log: (line: string) => void): Promise<Page> {
  const socket = new WebSocket(address);
  const pending = new Map<number, { resolve: (value: Json | undefined) => void; reject: (error: Error) => void }>();
  let nextId = 0;
  let closed = false;

  socket.addEventListener('message', (event) => {
    const message = messageSchema.parse(JSON.parse(String(event.data)));
    if (message.method === 'Runtime.consoleAPICalled') {
      log(
        consoleSchema
          .parse(message.params)
          .args.map((arg) => String(arg.value ?? ''))
          .join(' '),
      );
    }
    if (message.method === 'Runtime.exceptionThrown') log(`page error: ${JSON.stringify(message.params)}`);
    const waiting = message.id === undefined ? undefined : pending.get(message.id);
    if (message.id === undefined || waiting === undefined) return;
    pending.delete(message.id);
    if (message.error) return waiting.reject(new Error(message.error.message));
    waiting.resolve(message.result);
  });
  socket.addEventListener('close', () => {
    closed = true;
    for (const waiting of pending.values()) waiting.reject(new Error('Chrome closed the DevTools socket.'));
    pending.clear();
  });
  await new Promise<void>((ready, failed) => {
    socket.addEventListener('open', () => ready(), { once: true });
    socket.addEventListener('error', () => failed(new Error(`No DevTools socket at ${address}.`)), { once: true });
  });

  function send(method: string, params: Json): Promise<Json | undefined> {
    if (closed) return Promise.reject(new Error('Chrome closed the DevTools socket.'));
    nextId += 1;
    const id = nextId;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }

  await send('Runtime.enable', {});
  return {
    async evaluate(expression) {
      const reply = evaluationSchema.parse(
        await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }),
      );
      if (reply.exceptionDetails) {
        throw new Error(reply.exceptionDetails.exception?.description ?? 'The page threw an error.');
      }
      return reply.result.value;
    },
  };
}

async function stop(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const gone = new Promise<void>((done) => child.once('exit', () => done()));
  child.kill();
  const timer = setTimeout(() => child.kill('SIGKILL'), STOP_TIMEOUT_MS);
  await gone;
  clearTimeout(timer);
}

export async function launchChrome(opts: {
  /** Chrome's working folder. Its profile, home and temporary files are made inside. */
  dir: string;
  profile: string;
  url: string;
  flags: string[];
  log: (line: string) => void;
}): Promise<Chrome> {
  const home = join(opts.dir, 'home');
  const profile = join(opts.dir, opts.profile);
  for (const folder of [join(opts.dir, 't'), home, profile]) mkdirSync(folder, { recursive: true });
  const portFile = join(profile, 'DevToolsActivePort');
  rmSync(portFile, { force: true });
  const child = spawn(
    process.env.CHROME_BIN ?? 'google-chrome-stable',
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      ...opts.flags,
      opts.url,
    ],
    {
      cwd: opts.dir,
      // A long TMPDIR makes Chrome's socket path too long, so it is short and relative to the working folder.
      env: {
        ...process.env,
        HOME: home,
        XDG_CONFIG_HOME: join(home, '.config'),
        XDG_CACHE_HOME: join(home, '.cache'),
        XDG_DATA_HOME: join(home, '.local/share'),
        TMPDIR: 't',
      },
      stdio: 'ignore',
    },
  );
  let spawnError: Error | null = null;
  child.on('error', (error) => {
    spawnError = error;
  });
  try {
    const port = await until(async () => {
      if (spawnError !== null) throw spawnError;
      if (child.exitCode !== null) throw new Error(`Chrome ended with code ${child.exitCode} at the start.`);
      return existsSync(portFile) ? (readFileSync(portFile, 'utf8').split('\n')[0] ?? null) : null;
    }, 'DevTools port');
    const address = await until(async () => {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      const targets = targetsSchema.parse(await response.json());
      return targets.find((target) => target.type === 'page')?.webSocketDebuggerUrl ?? null;
    }, 'page');
    const page = await connect(address, opts.log);
    await until(async () => ((await page.evaluate('document.title')) === 'ready' ? true : null), 'ready page');
    return { page, pid: child.pid ?? 0, close: () => stop(child) };
  } catch (error) {
    await stop(child);
    throw error;
  }
}
