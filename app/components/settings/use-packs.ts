/**
 * The pack list and the state of each pack. `Packs` has no change event, so the states are read again
 * after every action and, while one is moving, every second.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import type { PackEntry, Packs, PackState } from '#app/lib/packs/manifest';
import { reportError } from '#app/lib/report-error';
import { isMoving, listedPacks } from './packs-model';

export interface PackRowState {
  pack: PackEntry;
  state: PackState;
}

export type PackList = { status: 'loading' } | { status: 'failed' } | { status: 'ready'; rows: PackRowState[]; usedBytes: number };

const POLL_MS = 1000;

async function readPacks(packs: Packs): Promise<PackList> {
  const manifest = await packs.manifest();
  const rows = await Promise.all(listedPacks(manifest).map(async (pack) => ({ pack, state: await packs.state(pack.id) })));
  return { status: 'ready', rows, usedBytes: await packs.usedBytes() };
}

export function usePacks(packs: Packs) {
  const [list, setList] = useState<PackList>({ status: 'loading' });
  const running = useRef(new Map<string, AbortController>());

  const refresh = useCallback(async () => {
    try {
      setList(await readPacks(packs));
    } catch (cause) {
      reportError(cause, { operation: 'read-packs' });
      setList({ status: 'failed' });
    }
  }, [packs]);

  useEffect(() => void refresh(), [refresh]);

  const moving = list.status === 'ready' && list.rows.some((row) => isMoving(row.state));
  useEffect(() => {
    if (!moving) return;
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [moving, refresh]);

  const download = useCallback(
    async (id: string) => {
      const controller = new AbortController();
      running.current.set(id, controller);
      const show = (state: PackState) =>
        setList((shown) =>
          shown.status !== 'ready' ? shown : { ...shown, rows: shown.rows.map((row) => (row.pack.id === id ? { ...row, state } : row)) },
        );
      try {
        await packs.download(id, { signal: controller.signal, onProgress: (received, total) => show({ state: 'downloading', received, total }) });
      } catch (cause) {
        // A pause or a cancel is the reader's own doing. Any other failure shows in the pack's state.
        if (!controller.signal.aborted) reportError(cause, { operation: 'download-pack' });
      }
      running.current.delete(id);
      await refresh();
    },
    [packs, refresh],
  );

  const stop = useCallback((id: string) => running.current.get(id)?.abort(), []);

  const remove = useCallback(
    async (id: string) => {
      await packs.remove(id);
      await refresh();
    },
    [packs, refresh],
  );

  return { list, refresh, download, stop, remove };
}
