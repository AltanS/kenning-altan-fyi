/**
 * The one object the screens call. The written voice and the written moves are here. The talk and the second look
 * belong to the hand that owns the talk, and come in through `deps.talk` by the same contract.
 */
import type { ChatMessage } from '#app/lib/ai/contracts';
import { styleOf, type AskStyle, type TutorMove } from '#app/lib/ai/tutor/ask-table';
import { createCheckTranslation, createExploreEntry } from '#app/lib/ai/tutor/capable-moves';
import { readExplainLang, type TutorReading } from '#app/lib/ai/tutor/content';
import { phrasePattern } from '#app/lib/ai/features/find-phrase';
import { groundQuestion, type Grounding } from '#app/lib/ai/tutor/grounding';
import { STANDING_QUESTIONS } from '#app/lib/ai/tutor/moves/standing';
import { packContext, type AskOptions, type LearnerCard, type Tutor, type TutorAnchor, type TutorModel } from '#app/lib/ai/tutor/contracts';
import { createCourseWish, type WishText } from '#app/lib/ai/tutor/course-wish';
import { bracesToQuotes } from '#app/lib/ai/tutor/marked-text';
import { createReadLearnerCard } from '#app/lib/ai/tutor/learner-card';
import { askRule } from '#app/lib/ai/tutor/moves/ask-rule';
import { askSentence } from '#app/lib/ai/tutor/moves/ask-sentence';
import { askWord } from '#app/lib/ai/tutor/moves/ask-word';
import { explainMiss } from '#app/lib/ai/tutor/moves/explain-miss';
import { isShort, type AskInput, type Prompt } from '#app/lib/ai/tutor/moves/move';
import { weekLesson } from '#app/lib/ai/tutor/moves/week-lesson';
import { createExamples, createSecondTranslation, createSentenceParts } from '#app/lib/ai/tutor/note-moves';
import { runMove, type MoveDeps } from '#app/lib/ai/tutor/run-move';
import { createReadWeek } from '#app/lib/ai/tutor/week';
import { createWritten, type WrittenDeps } from '#app/lib/ai/tutor/written';

export interface TutorDeps extends TutorReading, MoveDeps {
  model: () => Promise<TutorModel | null>;
  capableModel?: () => Promise<TutorModel | null>;
  talk: Pick<Tutor, 'secondLook' | 'openTalk'>;
  wishText: (wish: WishText) => string;
  slotText: WrittenDeps['slotText'];
  now?: () => number;
}

/** The field of a question takes this much. */
export const MOST_QUESTION_LETTERS = 300;
const NO_GROUND: Grounding = { lines: [], hasRule: false, hasTeacherNote: false };

type AskAnchor = Parameters<Tutor['ask']>[0];

const MOVES = {
  word: 'ask-word',
  sentence: 'ask-sentence',
  rule: 'ask-rule',
  miss: 'explain-miss',
  week: 'week-lesson',
} as const satisfies Record<AskAnchor['kind'], TutorMove>;

function promptFor(anchor: AskAnchor, input: AskInput): Prompt {
  switch (anchor.kind) {
    case 'word':
      return askWord(input);
    case 'sentence':
      return askSentence(input);
    case 'rule':
      return askRule(input);
    case 'miss':
      return explainMiss({ ...input, typed: anchor.typed });
    case 'week':
      return weekLesson(input);
  }
}

/** An earlier answer is there to be understood, not to be repeated, so its start is enough. */
const MOST_BEFORE_LETTERS = { short: 300, long: 800 } as const;
const MOST_BEFORE = 2;

function historyOf(before: NonNullable<AskOptions['before']>, { kind, style }: { kind: AskAnchor['kind']; style: AskStyle }): ChatMessage[] {
  const turns = Math.min(MOST_BEFORE, style.historyTurns);
  const most = MOST_BEFORE_LETTERS[isShort(style) ? 'short' : 'long'];
  if (turns === 0) return [];
  return before.slice(-turns).flatMap(({ question, answer }): ChatMessage[] => [
    { role: 'user', content: (question ?? STANDING_QUESTIONS[kind]).slice(0, MOST_QUESTION_LETTERS) },
    { role: 'assistant', content: bracesToQuotes(answer).slice(0, most) },
  ]);
}

export function createTutor(deps: TutorDeps): Tutor {
  const now = deps.now ?? Date.now;
  const week = createReadWeek(deps);
  const readCard = createReadLearnerCard({ ...deps, readWeek: week });
  const levelOfAnchor = async (anchor: TutorAnchor): Promise<LearnerCard['level']> => (await readCard(anchor, now())).level;

  async function ask(anchor: AskAnchor, { question, before = [], onSentence, signal }: AskOptions) {
    const asked = question?.trim() || null;
    if (asked !== null && asked.length > MOST_QUESTION_LETTERS) throw new Error('A question has at most ' + MOST_QUESTION_LETTERS + ' characters.');
    const model = await deps.model();
    if (model === null) return { state: 'no-model' } as const;
    const move = MOVES[anchor.kind];
    const style = styleOf(move, { model: model.ref.model, place: model.place, override: model.cls });
    const card = await readCard(anchor, now());
    const { lang, explainIn, level } = card;
    // The week has its topics already. Every other question is grounded in the rules and forms that fit it.
    const ground = anchor.kind === 'week' ? NO_GROUND : await groundQuestion(deps, { anchor, question: asked, explainIn });
    // A small model talks about whatever it is told, so a question gets nothing about the learner but the level.
    const isOwnCardOnly = style.cls === 'small' && anchor.kind !== 'week';
    const about = isOwnCardOnly ? card.lines.filter(({ kind }) => kind === 'anchor' || kind === 'level') : card.lines;
    const lines = [...about, ...ground.lines.map(({ text, weight }) => ({ kind: 'rule' as const, text, weight }))];
    const facts = packContext({ ...card, lines }, style.contextTokens);
    const prompt = promptFor(anchor, { style, lang, explainIn, level, facts, hasRule: ground.hasRule, hasTeacherNote: ground.hasTeacherNote, question: asked, history: historyOf(before, { kind: anchor.kind, style }) });
    // "Is it el or la?": an answer may quote a form that the learner asked about.
    const known = asked === null ? facts : [...facts, asked];
    const answer = await runMove(deps, { move, model, style, prompt, lang, explainIn, facts: known, onSentence, signal });
    if (answer.state !== 'ok') return answer;
    const told = ground.lines.flatMap(({ text, unitId }) => (unitId !== null && facts.includes(text) ? [unitId] : []));
    return { ...answer, sources: [...new Set(told)].map((unitId) => ({ unitId })) };
  }

  const parts = createSentenceParts(deps);
  const examples = createExamples(deps);
  const capableModel = deps.capableModel ?? deps.model;
  const capableDeps = { port: deps.port, info: deps.info, capableModel, explainIn: () => readExplainLang(deps.store) };

  const moreExamples: Tutor['moreExamples'] = async (anchor, { phrase, signal }) => {
    const { lang } = anchor;
    const [card, lexicon, rows] = await Promise.all([readCard(anchor, now()), deps.content.lexicon(), deps.store.rows.items.list()]);
    const meaningLang = anchor.kind === 'sentence' ? anchor.translationLang : card.explainIn;
    const meaning = lexicon?.words(phrase, lang)[0]?.concept.words[meaningLang].lemma ?? '';
    const own = anchor.kind === 'sentence' ? anchor.text : (rows.find(({ id }) => id === anchor.itemId)?.context ?? '');
    const pattern = phrasePattern({ phrase, lang, lexicon });
    return examples({ lang, level: card.level, phrase: { text: phrase, meaning, pattern }, own, signal });
  };

  return {
    model: deps.model,
    capableModel,
    sentenceParts: ({ text, lang, translation, translationLang }, signal) => parts({ sentence: text, lang, translation, translationLang, signal }),
    moreExamples,
    secondTranslation: createSecondTranslation(deps),
    checkTranslation: createCheckTranslation(capableDeps),
    exploreEntry: createExploreEntry(capableDeps),
    infoOf: deps.info,
    written: createWritten({ ...deps, readWeek: week, now }),
    ask,
    secondLook: deps.talk.secondLook,
    openTalk: deps.talk.openTalk,
    week,
    courseWish: createCourseWish({ ...deps, readWeek: week, now, level: levelOfAnchor }),
  };
}
