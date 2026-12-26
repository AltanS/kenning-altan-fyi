/**
 * The partner of a scene, played by the language model. Code owns the scene: what is settled, what was said, what it
 * costs and when it ends. The model writes one line at a time, and the guards read it before the learner does.
 */
import type { LanguageModel } from '#app/lib/ai/contracts';
import { generateText, openModel, type FeatureDeps } from '#app/lib/ai/features/feature';
import { checkReply } from '#app/lib/ai/features/talk/check-line';
import type { Moment } from '#app/lib/ai/features/talk/facts';
import { intercept } from '#app/lib/ai/features/talk/intercept';
import { isMeant } from '#app/lib/ai/features/talk/meant';
import { messagesOf, noteText, systemText, TALK_LIMITS } from '#app/lib/ai/features/talk/prompt';
import { isQuestion, kindOf } from '#app/lib/ai/features/talk/question';
import { fallbackLine, nearFacts, needsNote, nextQuestion, writtenReply } from '#app/lib/ai/features/talk/reply';
import { EMPTY_STATE, hear, learnerLines, settledAnswers, speak, type TalkCard } from '#app/lib/ai/features/talk/state';
import { sumLine } from '#app/lib/ai/features/talk/sum';
import { sentencesOf, withoutCutEnd } from '#app/lib/ai/features/talk/words';
import { ModelError } from '#app/lib/ai/lm/errors';
import type { Scene } from '#app/lib/tutor/types';

export interface TalkTurn {
  /** null: the partner says nothing, `aside` tells why. */
  line: string | null;
  aside: 'language-question' | 'off-scene' | null;
  /** The partner said goodbye, or the turns are used up. */
  ended: boolean;
}

export type TalkReply = { state: 'ok'; turn: TalkTurn } | { state: 'stopped' } | { state: 'other-tab' };

export interface TalkSession {
  readonly unread: boolean;
  readonly opening: string;
  readonly maxTurns: number;
  /** Starts the model. */
  prepare(signal?: AbortSignal): Promise<'ready' | 'stopped' | 'other-tab'>;
  /** One line of the learner. After 'stopped' the same line can be sent again. */
  say(text: string, signal?: AbortSignal): Promise<TalkReply>;
  /** Ids of the goals whose phrase the learner has used. */
  usedGoals(): ReadonlySet<string>;
}

/** What a talk needs of a scene. */
export interface TalkScene extends Pick<Scene, 'id' | 'lang' | 'goals' | 'talk'> {
  partner: Pick<Scene['partner'], 'address'>;
}

/** null: the scene keeps its written dialogue. */
export type OpenTalk = (scene: TalkScene) => Promise<TalkSession | null>;

type Answer = { state: 'line'; text: string } | { state: 'stopped' } | { state: 'other-tab' };

interface Asking {
  model: LanguageModel;
  system: string;
  moment: Moment;
  signal?: AbortSignal;
}

/** What goes behind the learner's line. The second try knows the facts near the question, or what was refused. */
function noteFor(moment: Moment, refused: string | null): string {
  const isAsked = moment.kind === 'question';
  const isRetry = refused !== null;
  return noteText({
    lang: moment.card.lang,
    isReaction: needsNote(moment) || (isRetry && !isAsked),
    near: isRetry && isAsked ? nearFacts(moment) : [],
    refused,
  });
}

/** The model gets two tries. null: neither may be shown. */
async function modelLine({ model, system, moment, signal }: Asking): Promise<Answer | null> {
  const { card, state } = moment;
  let refused: string | null = null;
  for (const temperature of [TALK_LIMITS.temperature, TALK_LIMITS.againTemperature]) {
    const messages = messagesOf({ card, state, note: noteFor(moment, refused) });
    const answer = await generateText(model, {
      system,
      messages,
      maxTokens: TALK_LIMITS.maxTokens,
      temperature,
      signal,
    });
    if (answer.state !== 'text') return answer;
    // The token limit is low. A sentence without a full stop that the model ended itself is whole.
    const isCut = answer.finish === 'length';
    const text = (isCut && withoutCutEnd(answer.text, card.lang)) || answer.text;
    const checked = checkReply(text, { ...moment, isLastTry: refused !== null });
    if (checked.ok) return { state: 'line', text: checked.text };
    refused = answer.text.trim();
  }
  return null;
}

/**
 * One request whose answer nobody reads. After it the runtime has the long system text in its cache, while the learner
 * reads the opening. It takes no signal, because the screen ends that one with the first line. A failure shows at the
 * next request.
 */
function warmUp({ model, system, card }: { model: LanguageModel; system: string; card: TalkCard }): void {
  const opened = speak(card, EMPTY_STATE, card.opening);
  const state = { ...opened, lines: [...opened.lines, { who: 'learner' as const, text: '.' }] };
  const messages = messagesOf({ card, state, note: '' });
  const request = { system, messages, maxTokens: 1, temperature: TALK_LIMITS.temperature };
  void model.generate(request).catch(() => undefined);
}

/** The last turn: the answer without a new question, then the goodbye. */
function withClose(line: string, card: TalkCard): string {
  const said = sentencesOf(line, card.lang).filter((sentence) => !isQuestion(sentence, card.lang));
  return [...said, card.close].join(' ');
}

function createSession({
  model,
  unread,
  scene,
  card,
}: {
  model: LanguageModel;
  unread: boolean;
  scene: TalkScene;
  card: TalkCard;
}): TalkSession {
  const { lang } = card;
  const system = systemText(card, scene.partner.address);
  let state = speak(card, EMPTY_STATE, card.opening);
  let isWarm = false;
  const used = new Set<string>();

  /** Only now is the learner's line a part of the talk. After a stopped model the same line comes again. */
  const settle = (moment: Moment, { line, ended }: { line: string; ended: boolean }): TalkReply => {
    state = speak(card, moment.state, line);
    for (const goal of scene.goals) {
      if (goal.phrases.some((phrase) => isMeant({ phrase, text: moment.learner, lang }))) used.add(goal.id);
    }
    return { state: 'ok', turn: { line, aside: null, ended } };
  };

  /** The last turn gets the goodbye. Before it, a line that settled something is followed by the next question. */
  const finish = (moment: Moment, { line, isSum }: { line: string; isSum: boolean }): TalkReply => {
    if (learnerLines(moment.state).length >= card.maxTurns) {
      return settle(moment, { line: withClose(line, card), ended: true });
    }
    const next = isSum ? null : nextQuestion(moment, line);
    return settle(moment, { line: next === null ? line : `${line} ${next}`, ended: false });
  };

  /** A sum comes from code, a reply that the author wrote for this moment too, and the rest from the model. */
  const answerTo = async (moment: Moment, opts: { isSum: boolean; signal?: AbortSignal }): Promise<TalkReply> => {
    if (opts.isSum) {
      const all = card.matters.flatMap((matter) => matter.answers);
      const sum = sumLine({ answers: settledAnswers(moment.state), all, lines: moment.state.lines, lang });
      if (sum !== null) return finish(moment, { line: sum, isSum: true });
    }
    const written = writtenReply(moment);
    if (written !== null) return finish(moment, { line: written, isSum: false });
    const answer = await modelLine({ model, system, moment, signal: opts.signal });
    if (answer === null) return finish(moment, { line: fallbackLine(moment), isSum: false });
    return answer.state === 'line' ? finish(moment, { line: answer.text, isSum: false }) : answer;
  };

  return {
    unread,
    opening: card.opening,
    maxTurns: card.maxTurns,
    usedGoals: () => used,
    async prepare(signal) {
      try {
        await model.load({ signal });
      } catch (error) {
        signal?.throwIfAborted();
        if (error instanceof ModelError) return error.reason === 'other-tab' ? 'other-tab' : 'stopped';
        throw error;
      }
      if (!isWarm) warmUp({ model, system, card });
      isWarm = true;
      return 'ready';
    },
    async say(text, signal) {
      const learner = text.trim();
      const intercepted = intercept({ text: learner, lang, isFirst: state.lines.length === 1 });
      if (intercepted === 'language-question' || intercepted === 'off-scene') {
        return { state: 'ok', turn: { line: null, aside: intercepted, ended: false } };
      }
      const moment: Moment = { card, learner, kind: kindOf(learner, lang), ...hear(card, state, learner) };
      if (intercepted === 'goodbye') return settle(moment, { line: card.close, ended: true });
      return answerTo(moment, { isSum: intercepted === 'sum', signal });
    },
  };
}

export function createOpenTalk(deps: FeatureDeps): OpenTalk {
  return async (scene) => {
    const { talk, lang } = scene;
    // Without matters code could not tell what is settled, so the written dialogue stays.
    if (talk?.matters === undefined) return null;
    const open = await openModel(deps, { feature: 'talk', target: lang, source: null });
    if (open === null) return null;
    return createSession({ ...open, scene, card: { ...talk, matters: talk.matters, lang } });
  };
}
