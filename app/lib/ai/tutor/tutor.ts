/**
 * The one object the screens call. The written voice and the written moves are here. The talk and the second look
 * belong to the hand that owns the talk, and come in through `deps.talk` by the same contract.
 */
import type { ChatMessage } from '#app/lib/ai/contracts';
import { styleOf, type AskStyle, type TutorMove } from '#app/lib/ai/tutor/ask-table';
import type { TutorReading } from '#app/lib/ai/tutor/content';
import { packContext, type AskOptions, type LearnerCard, type Tutor, type TutorAnchor, type TutorModel } from '#app/lib/ai/tutor/contracts';
import { createCourseWish, type WishText } from '#app/lib/ai/tutor/course-wish';
import { bracesToQuotes } from '#app/lib/ai/tutor/marked-text';
import { createReadLearnerCard } from '#app/lib/ai/tutor/learner-card';
import { askRule } from '#app/lib/ai/tutor/moves/ask-rule';
import { askSentence } from '#app/lib/ai/tutor/moves/ask-sentence';
import { askWord } from '#app/lib/ai/tutor/moves/ask-word';
import { explainMiss } from '#app/lib/ai/tutor/moves/explain-miss';
import type { AskInput, Prompt } from '#app/lib/ai/tutor/moves/move';
import { weekLesson } from '#app/lib/ai/tutor/moves/week-lesson';
import { createExamples, createSecondTranslation, createSentenceParts } from '#app/lib/ai/tutor/note-moves';
import { phrasePattern } from '#app/lib/ai/tutor/phrase-pattern';
import { runMove, type MoveDeps } from '#app/lib/ai/tutor/run-move';
import { createReadWeek } from '#app/lib/ai/tutor/week';
import { createWritten, type WrittenDeps } from '#app/lib/ai/tutor/written';

export interface TutorDeps extends TutorReading, MoveDeps {
  model: () => Promise<TutorModel | null>;
  talk: Pick<Tutor, 'secondLook' | 'openTalk'>;
  wishText: (wish: WishText) => string;
  slotText: WrittenDeps['slotText'];
  now?: () => number;
}

/** The field of a question takes this much. */
export const MOST_QUESTION_LETTERS = 300;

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

/** The questions and answers about one thing, while this object lives. Nothing of it is stored. */
function createHistory() {
  const kept = new Map<string, ChatMessage[]>();
  return {
    of: (anchor: TutorAnchor, style: AskStyle): ChatMessage[] => (style.historyTurns === 0 ? [] : (kept.get(JSON.stringify(anchor)) ?? []).slice(-2 * style.historyTurns)),
    add: (anchor: TutorAnchor, turn: readonly ChatMessage[]): void => {
      const key = JSON.stringify(anchor);
      kept.set(key, [...(kept.get(key) ?? []), ...turn]);
    },
  };
}

export function createTutor(deps: TutorDeps): Tutor {
  const now = deps.now ?? Date.now;
  const week = createReadWeek(deps);
  const readCard = createReadLearnerCard({ ...deps, readWeek: week });
  const history = createHistory();
  const levelOfAnchor = async (anchor: TutorAnchor): Promise<LearnerCard['level']> => (await readCard(anchor, now())).level;

  async function ask(anchor: AskAnchor, { question, onSentence, signal }: AskOptions) {
    const asked = question?.trim() || null;
    if (asked !== null && asked.length > MOST_QUESTION_LETTERS) throw new Error('A question has at most ' + MOST_QUESTION_LETTERS + ' characters.');
    const model = await deps.model();
    if (model === null) return { state: 'no-model' } as const;
    const move = MOVES[anchor.kind];
    const style = styleOf(move, { model: model.ref.model, place: model.place, override: model.cls });
    const card = await readCard(anchor, now());
    const { lang, explainIn, level } = card;
    const facts = packContext(card, style.contextTokens);
    const prompt = promptFor(anchor, { style, lang, explainIn, level, facts, question: asked, history: history.of(anchor, style) });
    const answer = await runMove(deps, { move, model, style, prompt, lang, explainIn, facts, onSentence, signal });
    // The facts are left out of the history: every question brings them again.
    if (answer.state === 'ok') history.add(anchor, [{ role: 'user', content: asked ?? 'What should I know about this?' }, { role: 'assistant', content: bracesToQuotes(answer.value) }]);
    return answer;
  }

  const parts = createSentenceParts(deps);
  const examples = createExamples(deps);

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
    sentenceParts: ({ text, lang, translation, translationLang }, signal) => parts({ sentence: text, lang, translation, translationLang, signal }),
    moreExamples,
    secondTranslation: createSecondTranslation(deps),
    infoOf: deps.info,
    written: createWritten({ ...deps, readWeek: week, now }),
    ask,
    secondLook: deps.talk.secondLook,
    openTalk: deps.talk.openTalk,
    week,
    courseWish: createCourseWish({ ...deps, readWeek: week, now, level: levelOfAnchor }),
  };
}
