/**
 * The three moves that answer beside a sentence, asked as the tutor asks them: the builder and the row of the ask
 * table, then the guards. The device run and the bench both measure this.
 */
import type { GuardResult } from '#app/lib/ai/contracts';
import { hasMisleadingPart } from '#app/lib/ai/features/explain-sentence/check-parts';
import { checkTranslation, matchedParts } from '#app/lib/ai/lm/guards';
import type { Place } from '#app/lib/ai/model/port';
import { styleOf, type AskStyle, type TutorMove } from '#app/lib/ai/tutor/ask-table';
import type { Prompt } from '#app/lib/ai/tutor/moves/move';
import { secondTranslation, type TranslationFacts } from '#app/lib/ai/tutor/moves/second-translation';
import { sentenceParts } from '#app/lib/ai/tutor/moves/sentence-parts';
import type { Lang } from '#app/lib/lang';

export const PAGE_MOVES = ['sentence-parts', 'more-examples', 'second-translation'] as const satisfies readonly TutorMove[];
export type PageMove = (typeof PAGE_MOVES)[number];

/** The two that are one question and one answer. More examples can take several, see findExamples(). */
export type PageQuestion =
  | { move: 'sentence-parts'; sentence: string; lang: Lang; translation: string; translationLang: Lang }
  | { move: 'second-translation'; text: string; from: Lang; to: Lang; facts: TranslationFacts };

/** A long text needs more room than the row gives. */
const SPARE_TOKENS = 40;

function promptOf(question: PageQuestion, style: AskStyle): Prompt {
  switch (question.move) {
    case 'sentence-parts': {
      const prompt = sentenceParts(question);
      if (prompt === null) throw new Error(`No worked example for ${question.lang} and ${question.translationLang}.`);
      return prompt;
    }
    case 'second-translation':
      return secondTranslation({ ...question, facts: style.contextTokens === 0 ? null : question.facts });
  }
}

export function pageRequest(question: PageQuestion, asked: { model: string; place: Place }): Prompt & Pick<AskStyle, 'maxTokens' | 'temperature'> {
  const style = styleOf(question.move, asked);
  const least = question.move === 'second-translation' ? Math.ceil(question.text.length / 2) + SPARE_TOKENS : 0;
  return { ...promptOf(question, style), maxTokens: Math.max(style.maxTokens, least), temperature: style.temperature };
}

/** The limit cuts the last line in the middle, and no guard can see that. */
const wholeLines = ({ text, finish }: { text: string; finish: string }): string => (finish === 'length' ? text.split('\n').slice(0, -1).join('\n') : text);

/** What a learner would see of an answer. */
export function checkedAnswer(question: PageQuestion, answer: { text: string; finish: string }): GuardResult {
  switch (question.move) {
    case 'sentence-parts': {
      const checked = matchedParts({ ...question, answer: wholeLines(answer) });
      if (!checked.ok || !hasMisleadingPart({ ...question, lines: checked.text })) return checked;
      return { ok: false, failure: 'not-in-sentence' };
    }
    case 'second-translation':
      if (answer.finish === 'length') return { ok: false, failure: 'too-long' };
      return checkTranslation({ source: question.text, text: answer.text, to: question.to });
  }
}
