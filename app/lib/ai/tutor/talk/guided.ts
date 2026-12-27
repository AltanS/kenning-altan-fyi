/**
 * The guided way of a scene, for small models. Code owns the scene: what is settled, what was said, what it costs and
 * when it ends. The model writes one line at a time, and the guards read it before the learner does.
 */
import type { TalkLine } from '#app/lib/ai/contracts';
import { checkReply } from '#app/lib/ai/features/talk/check-line';
import type { Moment } from '#app/lib/ai/features/talk/facts';
import { intercept } from '#app/lib/ai/features/talk/intercept';
import { messagesOf, noteText, systemText } from '#app/lib/ai/features/talk/prompt';
import { isQuestion, kindOf } from '#app/lib/ai/features/talk/question';
import { fallbackLine, nearFacts, needsNote, nextQuestion, writtenReply } from '#app/lib/ai/features/talk/reply';
import { EMPTY_STATE, hear, learnerLines, settledAnswers, speak, type TalkCard, type TalkState } from '#app/lib/ai/features/talk/state';
import { sumLine } from '#app/lib/ai/features/talk/sum';
import { sentencesOf, withoutCutEnd } from '#app/lib/ai/features/talk/words';
import { answeredLines, triesOf, type AskLine, type LineAnswer, type LineStyle, type Partner, type SaidTurn } from './partner';
import { goalsUsed, type TalkScene } from './scene';

/** What goes behind the learner's line. The second try knows the facts near the question, or what was refused. */
function notesFor(moment: Moment, refused: string | null): string[] {
  const isAsked = moment.kind === 'question';
  const isRetry = refused !== null;
  const note = noteText({
    lang: moment.card.lang,
    isReaction: needsNote(moment) || (isRetry && !isAsked),
    near: isRetry && isAsked ? nearFacts(moment) : [],
    refused,
  });
  return note === '' ? [] : [note];
}

/** The last turn: the answer without a new question, then the goodbye. */
function withClose(line: string, card: TalkCard): string {
  const said = sentencesOf(line, card.lang).filter((sentence) => !isQuestion(sentence, card.lang));
  return [...said, card.close].join(' ');
}

function replayed(card: TalkCard, lines: readonly TalkLine[]): TalkState {
  if (lines.length === 0) return speak(card, EMPTY_STATE, card.opening);
  return lines.reduce(
    (state, { who, text }) => (who === 'partner' ? speak(card, state, text) : hear(card, state, text).state),
    EMPTY_STATE,
  );
}

export interface GuidedInput {
  ask: AskLine;
  scene: TalkScene;
  style: LineStyle;
  /** The lines of a talk that goes on. Empty for a new one. */
  lines: readonly TalkLine[];
}

/** null: without matters code cannot tell what is settled, so the scene keeps its written dialogue. */
export function createGuidedPartner({ ask, scene, style, lines }: GuidedInput): Partner | null {
  const { talk, lang } = scene;
  if (talk?.matters === undefined) return null;
  const card: TalkCard = { ...talk, matters: talk.matters, lang };
  const system = systemText(card, scene.partner.address);
  const { historyTurns, maxTokens } = style;
  let state = replayed(card, answeredLines(lines));

  /** The model gets two tries. null: neither may be shown. */
  const modelLine = async (moment: Moment, signal?: AbortSignal): Promise<LineAnswer | null> => {
    let refused: string | null = null;
    for (const temperature of triesOf(style)) {
      const messages = messagesOf({ lang, lines: moment.state.lines, notes: notesFor(moment, refused), historyTurns });
      const answer = await ask({ system, messages, maxTokens, temperature, signal });
      if (!answer.ok) return answer;
      // The token limit is low. A sentence without a full stop that the model ended itself is whole.
      const text = (answer.finish === 'length' && withoutCutEnd(answer.text, lang)) || answer.text;
      const checked = checkReply(text, { ...moment, isLastTry: refused !== null });
      if (checked.ok) return { ...answer, text: checked.text };
      refused = answer.text.trim();
    }
    return null;
  };

  /** Only now is the learner's line a part of the talk. After a problem the same line comes again. */
  const settle = (moment: Moment, { line, ended }: { line: string; ended: boolean }): SaidTurn => {
    state = speak(card, moment.state, line);
    return { state: 'ok', turn: { line, aside: null, ended } };
  };

  /** The last turn gets the goodbye. Before it, a line that settled something is followed by the next question. */
  const finish = (moment: Moment, { line, isSum }: { line: string; isSum: boolean }): SaidTurn => {
    if (learnerLines(moment.state).length >= card.maxTurns) {
      return settle(moment, { line: withClose(line, card), ended: true });
    }
    const next = isSum ? null : nextQuestion(moment, line);
    return settle(moment, { line: next === null ? line : `${line} ${next}`, ended: false });
  };

  /** A sum comes from code, a reply that the author wrote for this moment too, and the rest from the model. */
  const answerTo = async (moment: Moment, opts: { isSum: boolean; signal?: AbortSignal }): Promise<SaidTurn> => {
    if (opts.isSum) {
      const all = card.matters.flatMap((matter) => matter.answers);
      const sum = sumLine({ answers: settledAnswers(moment.state), all, lines: moment.state.lines, lang });
      if (sum !== null) return finish(moment, { line: sum, isSum: true });
    }
    const written = writtenReply(moment);
    if (written !== null) return finish(moment, { line: written, isSum: false });
    const answer = await modelLine(moment, opts.signal);
    if (answer === null) return finish(moment, { line: fallbackLine(moment), isSum: false });
    return answer.ok ? finish(moment, { line: answer.text, isSum: false }) : { state: 'problem', problem: answer.problem };
  };

  return {
    opening: state.lines[0]?.text ?? card.opening,
    maxTurns: card.maxTurns,
    lines: () => state.lines,
    usedGoals: () => goalsUsed(scene, state.lines),
    async warmUp(signal) {
      const heard: readonly TalkLine[] = [...state.lines, { who: 'learner', text: '.' }];
      const messages = messagesOf({ lang, lines: heard, notes: [], historyTurns });
      const answer = await ask({ system, messages, maxTokens: 1, temperature: style.temperature, signal });
      return answer.ok ? 'ready' : answer.problem;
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
