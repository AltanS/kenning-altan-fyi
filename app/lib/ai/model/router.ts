/**
 * The ModelPort of the page: it finds the connection of a question, puts together what is known about the model, and
 * passes both on to whatever answers there. It holds no key and reaches no network.
 */
import type { Desks } from './desks';
import type { ModelInfos } from './model-infos';
import { NO_USAGE, type AiProblem, type AskRequest, type AskResult, type Connection, type ModelInfo, type ModelPort } from './port';

export interface RouterDeps {
  /** null: the connection is gone. */
  find: (connectionId: string) => Promise<Connection | null>;
  desks: Pick<Desks, 'of'>;
  infos: Pick<ModelInfos, 'of'>;
  /** An answer, or its problem, also says how the connection is. */
  onResult: (connectionId: string, result: AskResult) => void;
}

function refused(problem: AiProblem): AskResult {
  return { ok: false, problem, usage: NO_USAGE, retryAfterMs: null, mayHaveRun: false };
}

function lacksLanguage({ langs: known }: ModelInfo, { langs = [] }: AskRequest): boolean {
  return known !== undefined && !langs.every((lang) => known.includes(lang));
}

export function createRouter({ find, desks, infos, onResult }: RouterDeps): ModelPort {
  return {
    async ask(ref, request) {
      const connection = await find(ref.connectionId);
      if (connection === null) return refused('not-connected');
      const info = await infos.of(connection, ref.model);
      // Only a file of this device can be unknown, see ModelInfos.
      if (info === null) return refused('not-installed');
      // It would answer all the same, and nobody vouches for what it says there.
      if (lacksLanguage(info, request)) return refused('no-language');
      const result = await desks.of(connection).ask(info, request);
      onResult(connection.id, result);
      return result;
    },
    async info(ref) {
      const connection = await find(ref.connectionId);
      return connection === null ? null : infos.of(connection, ref.model);
    },
  };
}
