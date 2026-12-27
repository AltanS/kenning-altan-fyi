/** The connections, the roles and the lists of models, as the screens of the AI section read them. */
import { useCallback, useEffect, useEffectEvent, useState } from 'react';

import type { Connections, ConnectionView, KeyCheck, ModelInfo, ModelPort, ModelRef, Roles } from '#app/lib/ai/model/port';
import { reportError } from '#app/lib/report-error';
import { modelKey } from './ai-models';

export interface AiState {
  connections: readonly ConnectionView[];
  roles: Roles;
}

/** null until the first answer. */
export function useAiState(connections: Connections): AiState | null {
  const [state, setState] = useState<AiState | null>(null);

  useEffect(() => {
    let isCurrent = true;
    let turn = 0;
    const read = async (): Promise<void> => {
      turn += 1;
      const own = turn;
      try {
        const [list, roles] = await Promise.all([connections.list(), connections.roles()]);
        // A slow answer must not cover a newer one.
        if (isCurrent && own === turn) setState({ connections: list, roles });
      } catch (cause) {
        reportError(cause, { operation: 'read-connections' });
      }
    };
    void read();
    const stop = connections.subscribe(() => void read());
    return () => {
      isCurrent = false;
      stop();
    };
  }, [connections]);

  return state;
}

const NO_INFOS: ReadonlyMap<string, ModelInfo> = new Map();

/** What the models of the roles are called and cost, by `modelKey`. */
export function useModelInfos(info: ModelPort['info'], refs: readonly ModelRef[]): ReadonlyMap<string, ModelInfo> {
  const [infos, setInfos] = useState(NO_INFOS);
  // The list is a new one at each render. Its text tells whether anything in it has changed.
  const name = refs.map(({ connectionId, model }) => modelKey(connectionId, model)).join('\n');
  const read = useEffectEvent(async (isCurrent: () => boolean): Promise<void> => {
    try {
      const found = await Promise.all(refs.map(async (ref) => ({ ref, answer: await info(ref) })));
      const known = found.flatMap(({ ref, answer }) => (answer === null ? [] : [[modelKey(ref.connectionId, ref.model), answer] as const]));
      if (isCurrent()) setInfos(new Map(known));
    } catch (cause) {
      reportError(cause, { operation: 'read-model-info' });
    }
  });
  useEffect(() => {
    let isCurrent = true;
    void read(() => isCurrent);
    return () => {
      isCurrent = false;
    };
  }, [info, name]);
  return infos;
}

type Lists = ReadonlyMap<string, readonly ModelInfo[]>;
const NONE: Lists = new Map();

/** Kept for the page, so that a screen that is opened again does not ask every provider again. */
const known = new WeakMap<Connections, Lists>();

export interface ModelLists {
  /** null: nobody has read the list since the page was opened. */
  of: (connectionId: string) => readonly ModelInfo[] | null;
  /** Remembers what a check has found, and hands it on. */
  keep: (connectionId: string, check: KeyCheck) => KeyCheck;
  check: (connectionId: string) => Promise<KeyCheck>;
}

export function useModelLists(connections: Connections): ModelLists {
  const [lists, setLists] = useState<Lists>(() => known.get(connections) ?? NONE);
  const keep = useCallback(
    (connectionId: string, check: KeyCheck): KeyCheck => {
      if (!check.ok) return check;
      const next = new Map([...(known.get(connections) ?? NONE), [connectionId, check.models]]);
      known.set(connections, next);
      setLists(next);
      return check;
    },
    [connections],
  );
  return {
    of: (connectionId) => lists.get(connectionId) ?? null,
    keep,
    check: async (connectionId) => keep(connectionId, await connections.check(connectionId)),
  };
}
