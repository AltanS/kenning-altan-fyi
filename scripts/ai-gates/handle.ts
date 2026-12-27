/**
 * The moves of the tutor behind one function that takes a PageRequest. The page of the device run asks the model of the
 * device, and the tutor bench asks a model behind an endpoint in node: same way of asking, same items.
 */
import type { LanguageModel } from '#app/lib/ai/contracts';
import type { ModelRequest } from '#app/lib/ai/lm/client';
import { ModelError } from '#app/lib/ai/lm/errors';
import { ASK_TABLE, styleOf } from '#app/lib/ai/tutor/ask-table';
import { findExamples } from '#app/lib/ai/tutor/moves/more-examples';
import { createGuidedPartner } from '#app/lib/ai/tutor/talk/guided';
import type { AskLine, Partner } from '#app/lib/ai/tutor/talk/partner';
import type { TalkScene } from '#app/lib/ai/tutor/talk/scene';
import type { PageReply, PageRequest, Raw } from './page/protocol';
import { checkedAnswer, pageRequest, type PageQuestion } from './page-moves';

export type Outcome = Pick<PageReply, 'state' | 'shown' | 'failure' | 'modelId' | 'tier' | 'turn'>;

/** The requests that need no browser: everything but the ones about the device itself. */
export type FeatureRequest = Exclude<PageRequest, { kind: 'capability' | 'prepare' | 'load' }>;

export const plain = (state: Outcome['state']): Outcome => ({ state, shown: null, failure: null });

/** The same model, with every raw answer written down before a guard reads it. */
export function recording(model: LanguageModel, recorded: Raw[]): LanguageModel {
  return {
    modelId: model.modelId,
    runtime: model.runtime,
    status: () => model.status(),
    load: (opts) => model.load(opts),
    unload: () => model.unload(),
    async generate(request) {
      const started = performance.now();
      const result = await model.generate(request);
      // A warm-up asks for one token. Nobody reads its answer, and it is no turn of anything.
      if (request.maxTokens <= 1) return result;
      const ms = Math.round(performance.now() - started);
      const { ttftMs, tokens, tps } = result.stats;
      recorded.push({ text: result.text, finish: result.finish, ms, tokens, ttftMs: Math.round(ttftMs), tps });
      return result;
    },
  };
}

type Stopped = 'stopped' | 'other-tab';

const stopOf = (error: ModelError): Stopped => (error.reason === 'other-tab' ? 'other-tab' : 'stopped');

/** One request. Whatever ends the model is an answer, every other error is ours. */
async function generated(model: LanguageModel, request: ModelRequest): Promise<{ ok: true; text: string; finish: 'stop' | 'length' } | { ok: false; problem: Stopped }> {
  try {
    const { text, finish } = await model.generate(request);
    return finish === 'abort' ? { ok: false, problem: 'stopped' } : { ok: true, text, finish };
  } catch (error) {
    if (error instanceof ModelError) return { ok: false, problem: stopOf(error) };
    throw error;
  }
}

export type PartnerFor = (input: { ask: AskLine; scene: TalkScene }) => Partner | null;

const guided: PartnerFor = (input) => createGuidedPartner({ ...input, style: ASK_TABLE['talk-scene'].small, lines: [] });

type ExamplesRequest = Extract<FeatureRequest, { kind: 'examples' }>;

/** Every test item is written for this level. */
const LEVEL = 'A2';

function questionOf(request: Exclude<FeatureRequest, { kind: 'talk-open' | 'talk-say' | 'examples' }>): PageQuestion {
  switch (request.kind) {
    case 'sentence':
      return { ...request, move: 'sentence-parts' };
    case 'translate':
      return { ...request, move: 'second-translation' };
  }
}

export interface HandlerDeps {
  model: () => Promise<LanguageModel | null>;
  /** Another way of asking for a talk. The default is the one of the smallest class. */
  partnerFor?: PartnerFor;
}

/** One handler holds one talk at a time. */
export function createHandler({ model, partnerFor = guided }: HandlerDeps) {
  let talk: Partner | null = null;

  async function answer(question: PageQuestion): Promise<Outcome> {
    const opened = await model();
    if (opened === null) return plain('absent');
    const reply = await generated(opened, pageRequest(question, { model: opened.modelId, place: 'device' }));
    if (!reply.ok) return plain(reply.problem);
    const checked = checkedAnswer(question, reply);
    return checked.ok ? { ...plain('ok'), shown: checked.text } : { ...plain('refused'), failure: checked.failure };
  }

  async function examples({ lang, phrase, meaning, pattern, own }: ExamplesRequest): Promise<Outcome> {
    const opened = await model();
    if (opened === null) return plain('absent');
    const found = await findExamples({
      style: styleOf('more-examples', { model: opened.modelId, place: 'device' }),
      lang,
      level: LEVEL,
      phrase: { text: phrase, meaning },
      pattern: new RegExp(pattern, 'iu'),
      own,
      ask: (request) => generated(opened, request),
    });
    if (found.ok) return { ...plain('ok'), shown: found.lines.join('\n') };
    return 'problem' in found ? plain(found.problem) : { ...plain('refused'), failure: found.failure };
  }

  async function openTalk({ address, ...card }: Extract<FeatureRequest, { kind: 'talk-open' }>['scene']): Promise<Outcome> {
    const opened = await model();
    if (opened === null) return plain('absent');
    talk = partnerFor({ ask: (request) => generated(opened, request), scene: { ...card, partner: { address }, goals: [] } });
    if (talk === null) return plain('absent');
    try {
      await opened.load();
    } catch (error) {
      if (error instanceof ModelError) return plain(stopOf(error));
      throw error;
    }
    // Nobody waits for it, as in the app. A model that stopped says so at the first line.
    void talk.warmUp();
    return plain('ok');
  }

  async function sayTalk(text: string): Promise<Outcome> {
    if (talk === null) throw new Error('No talk is open.');
    const said = await talk.say(text);
    if (said.state === 'ok') return { ...plain('ok'), turn: said.turn };
    return plain(said.problem === 'other-tab' ? 'other-tab' : 'stopped');
  }

  return async function handle(request: FeatureRequest): Promise<Outcome> {
    switch (request.kind) {
      case 'talk-open':
        return openTalk(request.scene);
      case 'talk-say':
        return sayTalk(request.text);
      case 'examples':
        return examples(request);
      default:
        return answer(questionOf(request));
    }
  };
}
