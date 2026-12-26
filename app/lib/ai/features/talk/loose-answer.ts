/**
 * Answers in other words than the author's. No author can list them all, and a matter that code does not see as settled
 * is asked for again. Each rule needs a sign that the learner decides something, not only that he names a thing.
 */
import { isQuestion } from '#app/lib/ai/features/talk/question';
import { hasNegation, keyOf, sentencesOf, tellingWords, wordsOf } from '#app/lib/ai/features/talk/words';
import type { Lang } from '#app/lib/lang';
import type { TalkAnswer, TalkMatter } from '#app/lib/tutor/types';

export interface Said {
  matter: TalkMatter;
  text: string;
  lang: Lang;
}

/** "Tee ist gut." "Better outside." In the letters of `keyOf`. */
const TAKES = {
  de: /\b(ist (gut|besser)|passt|nehme|nehmen|hatten?( gern)?|mochten?|lieber|bitte)\b/g,
  en: /\b(is (good|better|fine)|take|have|(would|d) like|rather|better|please)\b/g,
  es: /\b(esta bien|(es )?mejor|tomo|tomamos|llevo|llevamos|quiero|queremos|quisiera|prefiero|por favor)\b/g,
  tr: /\b(daha iyi|(iyi )?olur|olsun|aliyor\w*|alayim|alalim|istiyor\w*|lutfen)\b/g,
} satisfies Record<Lang, RegExp>;

/** "Then I take it too." "Yes, one kilo is enough." Behind it stands no new thing. In the letters of `keyOf`. */
const POINTS_BACK = {
  de: /\b(davon|(ein|zwei|drei|\d+) (kilo|stuck)( davon| bitte| reicht)*|(nehme|nehmen) (ich|wir) (es|das|den|die|ihn|sie)( dazu| auch| bitte)*|(es|das|den|die|ihn|sie) (nehme|nehmen) (ich|wir)( dazu| auch| bitte)*|(ich|wir) (nehme|nehmen) (es|das|den|die|ihn|sie)( dazu| auch| bitte)*)$/,
  en: /\b((one|a|two|three|\d+) (kilos?|pieces?|slices?)( of (it|them|that|those))?( please| is enough| is fine)*|(take|have) (it|that|them|those)( too| then| please)*)$/,
  es: /\b((un|una|dos|tres|\d+) (kilos?|trozos?)( por favor| es suficiente| esta bien)*|(lo|la|los|las) (tomo|tomamos|llevo|llevamos|quiero|queremos)( tambien| entonces| por favor)*)$/,
  tr: /\b((bir|iki|uc|\d+) (kilo|dilim|parca)( lutfen| yeter| istiyorum| alayim| olsun)*|(onu|onlari|bunu)( da)? (al|istiyor)\w+( lutfen)*)$/,
} satisfies Record<Lang, RegExp>;

/** "I need no bag" and "I need no breakfast" have the need in common. In the letters of `keyOf`. */
const NEEDS =
  /\b(brauch\w*|need|like|want|necesit\w*|quier\w*|quer\w*|gerek\w*|lazim\w*|ihtiya\w*|ister\w*|isti\w*)\b/g;

/** "Ich bin Petrov.", "Aus Polen." What stands before the bare answer. In the letters of `keyOf`. */
const LEADS_IN = {
  de: /^(ich (bin|heisse|komme|arbeite|studiere) )?((aus|in|als) )?/,
  en: /^(i (am|m|come|work|study) )?((from|in|as) )?/,
  es: /^((yo )?(soy|vengo|trabajo|estudio) )?((de|en|como) )?/,
  tr: /^(ben )?/,
} satisfies Record<Lang, RegExp>;
/** "Petrov, Ivan Petrov." Longer lines are about something else, unless they name what was asked. */
const OPEN_WORDS = 3;
const NAMED_WORDS = 6;
const PLURAL_FROM = 4;

/** The sentences that state something: no question, and no "no" in them. */
function told(text: string, lang: Lang): string[] {
  return sentencesOf(text, lang).filter((sentence) => !isQuestion(sentence, lang) && !hasNegation(sentence, lang));
}

/** The words of an answer that say which one it is, without "I take" and "please". */
function tellingOf(answer: TalkAnswer, lang: Lang): Set<string> {
  const phrases = answer.phrases.filter((phrase) => !hasNegation(phrase, lang));
  return tellingWords(phrases.map((phrase) => keyOf(phrase, lang).replaceAll(TAKES[lang], ' ')).join(' '), lang);
}

/** The start of a word is cut at five letters, so "café" and "cafés" differ by one. */
function hasWord(words: ReadonlySet<string>, word: string): boolean {
  return words.has(word) || (word.length === PLURAL_FROM && words.has(`${word}s`));
}

/** The answers with a word in the text that no other answer of the matter has. */
function namedIn({ matter, text, lang }: Said): TalkAnswer[] {
  const said = tellingWords(text, lang);
  const words = matter.answers.map((answer) => tellingOf(answer, lang));
  return matter.answers.filter((_answer, index) =>
    [...words[index]].some(
      (word) => hasWord(said, word) && !words.some((other, at) => at !== index && other.has(word)),
    ),
  );
}

/**
 * The one answer that a line names: "Der Bus" for "Ich nehme den Bus". It needs a word that no other answer of the
 * matter has, so a matter with a single answer gives none.
 */
export function namedAnswer({ matter, text, lang }: Said): TalkAnswer | null {
  if (matter.many || matter.answers.length < 2) return null;
  const named = namedIn({ matter, text: told(text, lang).join(' '), lang });
  return named.length === 1 ? named[0] : null;
}

/** "Tee ist gut" without a question before it. "Ich mag Tee" takes none. */
export function takenAnswers({ matter, text, lang }: Said): TalkAnswer[] {
  if (matter.answers.length < 2) return [];
  const taking = told(text, lang).filter((sentence) => keyOf(sentence, lang).search(TAKES[lang]) !== -1);
  const named = namedIn({ matter, text: taking.join(' '), lang });
  return matter.many || named.length === 1 ? named : [];
}

function sharesOne(words: ReadonlySet<string>, others: ReadonlySet<string>): boolean {
  return [...words].some((word) => others.has(word));
}

/** "Elena Rossi." is a bare answer. "Only one person." has small words in it and is about something else. */
function isBare(sentence: string, lang: Lang): boolean {
  const words = keyOf(sentence, lang).replace(LEADS_IN[lang], '').split(' ').filter(Boolean);
  return words.length > 0 && words.length <= OPEN_WORDS && words.every((word) => tellingWords(word, lang).size > 0);
}

/** "Petrov." or "Der Name ist Petrov." after "Wie ist Ihr Name?", where the author wrote "ich heiße *". */
export function openAnswer({ matter, text, lang }: Said): TalkAnswer | null {
  const [answer, ...others] = matter.answers;
  if (answer === undefined || others.length > 0) return null;
  if (!answer.phrases.some((phrase) => phrase.endsWith(' *'))) return null;
  const asked = tellingWords(matter.asks.join(' '), lang);
  const isAnswer = told(text, lang).some((sentence) => {
    const { length } = wordsOf(sentence, lang);
    return isBare(sentence, lang) || (length <= NAMED_WORDS && sharesOne(tellingWords(sentence, lang), asked));
  });
  return isAnswer ? answer : null;
}

/** "Eine Tüte brauche ich nicht", where the author wrote "keine Tüte". */
export function refusedAnswer({ matter, text, lang }: Said): TalkAnswer | null {
  const [refusal, ...others] = matter.answers.filter((answer) =>
    answer.phrases.some((phrase) => hasNegation(phrase, lang)),
  );
  if (refusal === undefined || others.length > 0) return null;
  const thingsIn = (words: string) => tellingWords(keyOf(words, lang).replaceAll(NEEDS, ' '), lang);
  const phrases = thingsIn(refusal.phrases.filter((phrase) => hasNegation(phrase, lang)).join(' '));
  const things = new Set([...thingsIn(matter.asks.join(' '))].filter((word) => phrases.has(word)));
  const refuses = sentencesOf(text, lang).some(
    (sentence) => !isQuestion(sentence, lang) && hasNegation(sentence, lang) && sharesOne(thingsIn(sentence), things),
  );
  return refuses ? refusal : null;
}

/** What "it" is: the one thing that the last lines name, the newest first. */
export function pointedAnswer(opts: {
  matters: readonly TalkMatter[];
  text: string;
  /** The lines before, the newest first. */
  before: readonly string[];
  lang: Lang;
}): { matter: TalkMatter; answer: TalkAnswer } | null {
  const { matters, text, before, lang } = opts;
  if (!told(text, lang).some((sentence) => POINTS_BACK[lang].test(keyOf(sentence, lang)))) return null;
  for (const line of before) {
    const named = matters.flatMap((matter) =>
      namedIn({ matter, text: line, lang }).map((answer) => ({ matter, answer })),
    );
    if (named.length === 1) return named[0];
    if (named.length > 1) return null;
  }
  return null;
}
