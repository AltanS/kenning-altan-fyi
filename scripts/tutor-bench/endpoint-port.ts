/** The models of the bench behind the port of the app, so that a move is tested with the code that the app runs. */
import { defaultCaps, dialectOf, NO_USAGE, type AskRequest, type ModelPort } from '#app/lib/ai/model/port';
import { rowOf } from '#app/lib/ai/tutor/ask-table';
import type { TutorModel } from '#app/lib/ai/tutor/contracts';
import { createEndpointAsk, type EndpointModel, type Ledger, type Thinking } from './endpoint';

const PROVIDER = 'openrouter';

/** The way of asking follows the class of the model, as in the app. */
export function tutorModelOf({ id }: EndpointModel): TutorModel {
  const { family, cls } = rowOf(id, 'cloud');
  return { ref: { connectionId: 'bench', model: id }, provider: PROVIDER, place: 'cloud', name: 'OpenRouter', maker: null, label: id, cls, family };
}

/** 'off' is the weakest value that the model takes. */
function thinkingOf(model: EndpointModel, asked: AskRequest['thinking']): Thinking {
  return asked === 'off' || model.thinking === 'none' ? model.thinking : asked;
}

interface EndpointPortOptions {
  model: EndpointModel;
  dir: string;
  ledger: Ledger;
  /** Set: every question is asked with this one, whatever the row of the table says. */
  thinking?: AskRequest['thinking'];
}

export function createEndpointPort({ model, dir, ledger, thinking: always }: EndpointPortOptions): ModelPort {
  const asks = new Map<Thinking, ReturnType<typeof createEndpointAsk>>();
  const askFor = (thinking: Thinking) => {
    const ask = asks.get(thinking) ?? createEndpointAsk({ model: { ...model, thinking }, dir, ledger });
    asks.set(thinking, ask);
    return ask;
  };
  return {
    async ask(_ref, { system, messages, maxTokens, temperature, thinking, json, signal }) {
      const ask = askFor(thinkingOf(model, always ?? thinking));
      const { text, finish, ms } = await ask({ system, messages, maxTokens, temperature, json, signal });
      const schemaLevel = json === undefined ? null : 'strict';
      return { ok: true, text, finish, usage: NO_USAGE, schemaLevel, model: model.id, ms: { first: ms, total: ms } };
    },
    // Every model of the bench holds to a schema there (their "structured_outputs", 2026-12-27).
    async info() {
      const caps = { ...defaultCaps(dialectOf(PROVIDER)), schema: 'strict' as const };
      return { id: model.id, name: null, caps, capsFrom: 'provider', price: null, priceFrom: 'unknown' };
    },
  };
}
