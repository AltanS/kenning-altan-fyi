/**
 * The model that the browser gets for itself after a tap. It lives outside the screens, as model-download.ts does: the
 * browser goes on when the learner leaves Settings. It takes no pause, and it keeps the model for every site.
 */
import type { BrowserModel } from '#app/lib/ai/model/adapters/browser';
import type { Connections } from '#app/lib/ai/model/port';
import type { Lang } from '#app/lib/lang';
import { reportError } from '#app/lib/report-error';

/** progress: 0 to 1. The browser tells no size. */
export type BrowserLoad = { state: 'loading'; progress: number } | { state: 'failed' };

export interface BrowserWish {
  /** What the model has to know, so all that it can know. */
  langs: readonly Lang[];
  /** The learned language. */
  lang: Lang;
}

export interface BrowserDownload {
  /** null: nothing is on its way. */
  read: () => BrowserLoad | null;
  subscribe: (listener: () => void) => () => void;
  /** Call it inside the tap, because the browser starts no download without one. Resolves when it has ended. */
  start: (wish: BrowserWish) => Promise<void>;
}

export interface BrowserDownloadDeps {
  browserModel: Pick<BrowserModel, 'download'>;
  connections: Pick<Connections, 'list' | 'check' | 'roles' | 'setRole'>;
}

/** The tutor uses the new model where the role is empty, as it does with a new file, and only for a language it knows. */
async function takeInUse(connections: BrowserDownloadDeps['connections'], { langs, lang }: BrowserWish): Promise<void> {
  const browser = (await connections.list()).find(({ provider }) => provider === 'browser');
  if (browser === undefined) return;
  // The check also tells every screen that the model is here.
  const check = await connections.check(browser.id);
  const [model] = check.ok ? check.models : [];
  const { tutor } = await connections.roles();
  if (model === undefined || tutor !== null || !langs.includes(lang)) return;
  await connections.setRole('tutor', { connectionId: browser.id, model: model.id });
}

export function createBrowserDownload({ browserModel, connections }: BrowserDownloadDeps): BrowserDownload {
  let load: BrowserLoad | null = null;
  const listeners = new Set<() => void>();

  function show(next: BrowserLoad | null): void {
    load = next;
    for (const listener of listeners) listener();
  }

  return {
    read: () => load,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    async start(wish) {
      if (load?.state === 'loading') return;
      show({ state: 'loading', progress: 0 });
      try {
        await browserModel.download(wish.langs, { onProgress: (progress) => show({ state: 'loading', progress }) });
      } catch (cause) {
        reportError(cause, { operation: 'download-browser-model' });
        show({ state: 'failed' });
        return;
      }
      try {
        await takeInUse(connections, wish);
      } catch (cause) {
        reportError(cause, { operation: 'use-browser-model' });
      }
      show(null);
    },
  };
}
