/**
 * The partner of a scene, played by the language model. Code owns the scene: what is settled, what was said, what it
 * costs and when it ends. The model writes one line at a time, and the guards read it before the learner does.
 */
import type { LanguageModel } from '#app/lib/ai/contracts';
import { generateText, openModel, type FeatureDeps } from '#app/lib/ai/features/feature';
import { checkLine } from '#app/lib/ai/features/talk/check-line';
import { fallbackLine, freshSayings, isRemark, isTold, linesThatFit } from '#app/lib/ai/features/talk/card-lines';
import { intercept } from '#app/lib/ai/features/talk/intercept';
import { isMeant } from '#app/lib/ai/features/talk/meant';
import { messagesOf, systemText, TALK_LIMITS } from '#app/lib/ai/features/talk/prompt';
import {
  EMPTY_STATE,
  hear,
  learnerLines,
  settledAnswers,
  speak,
  sumLine,
  type TalkCard,
  type TalkState,
} from '#app/lib/ai/features/talk/state';
import { isQuestion, sentencesOf, withoutCutEnd } from '#app/lib/ai/features/talk/words';
import { ModelError } from '#app/lib/ai/lm/errors';
import type { Scene, TalkAnswer } from '#app/lib/tutor/types';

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

/** The learner has said something, and the partner has to answer. */
interface Moment {
  state: TalkState;
  learner: string;
  fresh: TalkAnswer[];
}

type Answer = { state: 'line'; text: string } | { state: 'stopped' } | { state: 'other-tab' };

/** The model gets two tries. The second one knows what was refused. null: neither may be shown. */
async function modelLine(opts: {
  model: LanguageModel;
  scene: TalkScene;
  card: TalkCard;
  moment: Moment;
  signal?: AbortSignal;
}): Promise<Answer | null> {
  const { model, scene, card, moment, signal } = opts;
  const system = systemText(card, scene.partner.address);
  const told = isTold(card, moment) ? 'told' : null;
  const react = isRemark(card, moment) ? 'remark' : told;
  const lines = react === 'remark' ? [] : linesThatFit(card, moment);
  const sayings = freshSayings(moment, card);
  const settled = settledAnswers(moment.state).map((answer) => answer.note);
  let refused: string | null = null;
  for (const temperature of [TALK_LIMITS.temperature, TALK_LIMITS.againTemperature]) {
    const messages = messagesOf({ card, state: moment.state, hints: { settled, sayings, lines, react, refused } });
    const answer = await generateText(model, {
      system,
      messages,
      maxTokens: TALK_LIMITS.maxTokens,
      temperature,
      signal,
    });
    if (answer.state !== 'text') return answer;
    const text = answer.finish === 'length' ? withoutCutEnd(answer.text, card.lang) : answer.text;
    const checked = checkLine(text, { card, state: moment.state, learner: moment.learner });
    if (checked.ok) return { state: 'line', text: checked.text };
    refused = text.trim() === '' ? null : text.trim();
  }
  return null;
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
  let state = speak(card, EMPTY_STATE, card.opening);
  const used = new Set<string>();

  /** Only now is the learner's line a part of the talk. After a stopped model the same line comes again. */
  const settle = (moment: Moment, { line, ended }: { line: string; ended: boolean }): TalkReply => {
    state = speak(card, moment.state, line);
    for (const goal of scene.goals) {
      if (goal.phrases.some((phrase) => isMeant({ phrase, text: moment.learner, lang }))) used.add(goal.id);
    }
    return { state: 'ok', turn: { line, aside: null, ended } };
  };

  return {
    unread,
    opening: card.opening,
    maxTurns: card.maxTurns,
    usedGoals: () => used,
    async prepare(signal) {
      try {
        await model.load({ signal });
        return 'ready';
      } catch (error) {
        signal?.throwIfAborted();
        if (error instanceof ModelError) return error.reason === 'other-tab' ? 'other-tab' : 'stopped';
        throw error;
      }
    },
    async say(text, signal) {
      const learner = text.trim();
      const kind = intercept({ text: learner, lang, isFirst: state.lines.length === 1 });
      if (kind === 'language-question' || kind === 'off-scene') {
        return { state: 'ok', turn: { line: null, aside: kind, ended: false } };
      }
      const moment: Moment = { learner, ...hear(card, state, learner) };
      if (kind === 'goodbye') return settle(moment, { line: card.close, ended: true });

      const isLast = learnerLines(moment.state).length >= card.maxTurns;
      const finish = (line: string) => settle(moment, { line: isLast ? withClose(line, card) : line, ended: isLast });
      const sum = kind === 'sum' ? sumLine(card, moment.state) : null;
      if (sum !== null) return finish(sum);
      const answer = await modelLine({ model, scene, card, moment, signal });
      if (answer === null) {
        const written = fallbackLine(card, moment);
        return written === null ? settle(moment, { line: card.close, ended: true }) : finish(written);
      }
      return answer.state === 'line' ? finish(answer.text) : answer;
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
