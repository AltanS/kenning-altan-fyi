/**
 * "Yes, there is a lift." to somebody who asks for one, on a card without a lift. The model says yes to most of these.
 */
import { asksForSomething, isQuestion } from '#app/lib/ai/features/talk/question';
import { contentWords, hasNegation, keyOf, sentencesOf, wordsOf } from '#app/lib/ai/features/talk/words';
import type { Lang } from '#app/lib/lang';

/** "Gibt es einen Aufzug?" In the letters of `keyOf`. */
const ASKS_WHAT_THERE_IS = {
  de: /\b(gibt es|gibts|haben sie|hast du|habt ihr|verkaufen sie)\b/,
  en: /\b(is there|are there|(do )?you have|have you|do you sell)\b/,
  es: /\b(hay|tiene|tienen|tienes|venden|vende)\b/,
  tr: /\bvar mi\w*\b/,
} satisfies Record<Lang, RegExp>;

/** "Hast du danach Hunger?" asks for no thing. In the letters of `keyOf`. */
const NO_THING = new Set(
  [
    'heute morgen jetzt danach spater hunger durst zeit lust',
    'today tomorrow now later afterwards after time',
    'hoy manana ahora luego despues hambre tiempo ganas',
    'bugun yarin simdi vakit vaktin vaktiniz zaman zamanin zamaniniz',
  ].flatMap((words) => words.split(' ')),
);

/** Whether the question asks for a thing that the known text does not name, and the answer names it too. */
function namesUnknownThing(opts: { question: string; answer: string; known: string; lang: Lang }): boolean {
  const { answer, known, lang } = opts;
  // "Wie lange haben Sie offen?" and "What do you have?" ask for no thing by its name.
  if (asksForSomething(opts.question, lang) || !ASKS_WHAT_THERE_IS[lang].test(keyOf(opts.question, lang))) return false;
  const question = wordsOf(opts.question, lang)
    .filter((word) => !NO_THING.has(word))
    .join(' ');
  const onCard = new Set(contentWords(known, lang));
  const inAnswer = new Set(contentWords(answer, lang));
  return contentWords(question, lang).some((word) => inAnswer.has(word) && !onCard.has(word));
}

/** A free table is no invention, and "No strawberries today" sends nobody the wrong way. */
const FREE = /\b(frei|free|libres?|bos)\b/;

export function promisesUnknown(opts: { sentence: string; learner: string; known: string; lang: Lang }): boolean {
  const { sentence, learner, known, lang } = opts;
  if (hasNegation(sentence, lang) || FREE.test(keyOf(sentence, lang))) return false;
  return sentencesOf(learner, lang).some(
    (question) => isQuestion(question, lang) && namesUnknownThing({ question, answer: sentence, known, lang }),
  );
}
