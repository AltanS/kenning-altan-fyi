/** Stands in until the adapters of LAYER are merged (app/lib/ai/model/adapters/). It can check a connection and nothing else. */
import type { MakeAdapter } from './gate-host';
import { NO_USAGE } from './port';

export const adapterFor: MakeAdapter = ({ dialect, baseUrl, key, send }) => ({
  check: async (signal) => {
    const headers = new Headers(dialect.headers);
    if (key !== null && dialect.auth === 'x-api-key') headers.set('x-api-key', key);
    if (key !== null && dialect.auth !== 'x-api-key') headers.set('Authorization', `Bearer ${key}`);
    try {
      const { status } = await send(`${baseUrl}${dialect.modelsPath ?? ''}`, { headers, signal });
      if (status === 401) return { ok: false, problem: 'key-rejected' };
      return status === 200 ? { ok: true, models: [], account: null } : { ok: false, problem: 'failed' };
    } catch {
      return { ok: false, problem: signal.aborted ? 'stopped' : 'unreachable' };
    }
  },
  ask: () => Promise.resolve({ ok: false, problem: 'failed', usage: NO_USAGE, retryAfterMs: null, mayHaveRun: false }),
});
