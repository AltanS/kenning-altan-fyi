/**
 * Every guard of the tutor by its name. A row of the ask table names the ones that run, so a move calls no guard by
 * itself. The guided way of a talk has more of its own (features/talk/check-line.ts), because there code leads.
 */
import { detectLanguage } from '#app/lib/ai/detect';
import { keyOf, sentencesOf } from '#app/lib/ai/features/talk/words';
import { hasWrongLength, MARKS, THINK_TAGS, wordsOf } from '#app/lib/ai/lm/guards';
import type { GuardName, TutorMove } from '#app/lib/ai/tutor/ask-table';
import { MIN_SHARED_WORDS } from '#app/lib/ai/tutor/contracts';
import type { ExplainLang, Lang } from '#app/lib/lang';
import type { CheckText } from './check';
import { normalise } from '#app/lib/tutor/check/normalise';

/** The text and what a guard needs besides it. A guard whose part is missing throws: its row asked for too much. */
export interface Checked {
  text: string;
  /** The language that the text has to be in. */
  lang: Lang;
  /** Prose about another language quotes its words, so only a clear sign makes it the wrong language. */
  isProse: boolean;
  maxWords: number;
  /** 'new-number', 'unknown-form', 'not-in-sentence': what the model was told, and what the learner said. */
  known?: readonly string[];
  /** 'repeat': the earlier lines of the model. */
  said?: readonly string[];
  /** 'length-ratio': the text that was translated. */
  source?: string;
  /** 'no-such-line', 'same', 'too-far': the learner's line. null: the number of the model names none. */
  line?: string | null;
}

function needed<Value>(value: Value | undefined, guard: GuardName): Value {
  if (value === undefined) throw new Error('The guard ' + guard + ' has nothing to compare the text with.');
  return value;
}

/** Between quotes stands the learned language. Between brackets after it stands its meaning. */
const QUOTES = /["“„«‘]([^"“”„«»‘’\n]+)["”“»’]/gu;

function quotesIn(text: string): string[] {
  return [...text.matchAll(QUOTES)].map(([, inner = '']) => inner);
}

/** Chinese, Cyrillic or Arabic letters: some open models slip into them in the middle of a line. */
const OTHER_SCRIPT = /[^\P{L}\p{Script=Latin}]/u;
/** Function words count one or two. A quoted word that the quotes did not catch may not decide. */
const PROSE_MARGIN = 3;

function isOtherLanguage({ text, lang, isProse }: Checked): boolean {
  if (OTHER_SCRIPT.test(text)) return true;
  const found = detectLanguage(isProse ? text.replaceAll(QUOTES, ' ') : text);
  return found.sure && found.lang !== lang && (!isProse || found.margin >= PROSE_MARGIN);
}

const numbersIn = (text: string): string[] => text.match(/\d+/gu) ?? [];

function hasNewNumber({ text, known }: Checked): boolean {
  const told = new Set(numbersIn(needed(known, 'new-number').join(' ')));
  return numbersIn(text).some((number) => !told.has(number));
}

/**
 * The partner judges the learner's language, or steps out of the role. "Das ist genau richtig für Sie" and "a big
 * mistake at work" are ordinary lines, so a word alone is not enough.
 */
const JUDGES_THE_LEARNER = {
  de: /\b(?:grammatik\w*|sprachmodell|als ki|(?:dein|ihr) (?:deutsch|satz)|sprachfehler|(?:satz|form|wort|aussprache) (?:ist|war) (?:nicht |ganz |fast )?(?:richtig|falsch|korrekt)|(?:richtig|korrekt) (?:heißt|wäre|sagt man)|man sagt (?:nicht|eher|besser))/iu,
  en: /\b(?:grammar|language model|as an ai|your (?:english|sentence)|(?:sentence|word|form|pronunciation) (?:is|was) (?:not |in)?(?:correct|right|wrong)|the correct (?:form|word|sentence)|(?:you|we) (?:should|would) say)\b/iu,
  es: /(?<!\p{L})(?:gramática|modelo de lenguaje|como ia|(?:tu|su) (?:español|frase)|(?:frase|palabra|forma) (?:es|está|era) (?:in)?correcta|lo correcto (?:es|sería)|se dice)(?!\p{L})/iu,
  tr: /(?:dil ?bilgisi|yapay zek[aâ] olarak|dil modeli|türkçen|cümlen|doğrusu ş|doğru söyle|yanlış söyle|şöyle denir)/iu,
} satisfies Record<Lang, RegExp>;

/** Shorter sentences come back in every talk: "Schön!", "Das tut mir leid." */
const REPEATED_WORDS = 4;

function repeats({ text, lang, said }: Checked): boolean {
  const earlier = needed(said, 'repeat');
  const keys = new Set(earlier.flatMap((line) => sentencesOf(line, lang).map((sentence) => keyOf(sentence, lang))));
  if (earlier.some((line) => keyOf(line, lang) === keyOf(text, lang))) return true;
  return sentencesOf(text, lang).some((sentence) => wordsOf(sentence).length >= REPEATED_WORDS && keys.has(keyOf(sentence, lang)));
}

/**
 * A text that calls the learner's answer right although code has called it a miss. "Your answer would be right if
 * the noun were masculine" explains the rule, so a condition behind it lets it pass.
 */
const CALLS_IT_RIGHT = {
  en: [
    /\b(?:your|the learner's|this|that|their) (?:answer|version|sentence|form|choice|word order)\b[^.!?]{0,40}\b(?:is|was|would be|can be|could be|seems|looks) (?:also |actually |in fact |still |perfectly |just as |equally |completely |technically )*(?:right|correct|fine|acceptable|possible|valid|ok|okay)\b(?! (?:if|when|with|for|after|only|in|as)\b)/iu,
    /\byou (?:are|were)(?: also| actually| in fact)? (?:right|correct)\b/iu,
    /\bboth(?: answers| forms| versions| sentences)? (?:are|can be|would be) (?:right|correct|fine|possible|acceptable|valid)\b/iu,
    /\b(?:is|was) (?:not|n't) (?:really |actually )?(?:wrong|a mistake)\b/iu,
    /\b(?:is|was|would be) (?:also|equally|just as) (?:right|correct|acceptable|possible|valid)\b/iu,
    /\b(?:should|could) (?:also )?(?:be accepted|count)\b/iu,
  ],
  de: [
    /(?<!\p{L})(?:deine|ihre|diese|die) (?:antwort|lösung|form|version|variante|wortstellung)(?!\p{L})(?! des)[^.!?]{0,40}(?<!\p{L})(?:ist|war|wäre|geht) (?:auch |eigentlich |aber |sogar |ebenfalls |genauso |grundsätzlich |durchaus |völlig )*(?:richtig|korrekt|möglich|in ordnung|okay|erlaubt|gut)(?!\p{L})(?! (?:wenn|bei|mit|nach|nur|falls|im|in)(?!\p{L}))/iu,
    /(?<!\p{L})du (?:hast|hattest) (?:recht|es richtig)(?!\p{L})/iu,
    /(?<!\p{L})beide(?: antworten| formen| varianten| versionen| sätze)? (?:sind|wären|gehen) (?:richtig|korrekt|möglich|in ordnung|erlaubt)(?!\p{L})/iu,
    /(?<!\p{L})(?:ist|war) (?:eigentlich |gar )?(?:nicht falsch|kein fehler)(?!\p{L})/iu,
    /(?<!\p{L})(?:ist|wäre|geht) (?:auch|ebenfalls|genauso) (?:richtig|korrekt|möglich|erlaubt)(?!\p{L})/iu,
    /(?<!\p{L})(?:sollte|müsste|könnte) (?:auch )?(?:gelten|zählen)(?!\p{L})/iu,
  ],
} satisfies Record<ExplainLang, RegExp[]>;

export function callsItRight(text: string, explainIn: ExplainLang): boolean {
  return CALLS_IT_RIGHT[explainIn].some((pattern) => pattern.test(text));
}

/** Prose is written in one of the two explanation languages, and the patterns stand in both, so either may speak. */
const isAgainstVerdict = ({ text }: Checked): boolean => callsItRight(text, 'en') || callsItRight(text, 'de');

/** A form in quotes that stands in nothing the model was told. A longer quote is an example, and it may be new. */
function hasUnknownForm({ text, known }: Checked): boolean {
  const told = new Set(needed(known, 'unknown-form').flatMap(wordsOf));
  return quotesIn(text).some((quote) => {
    const words = wordsOf(quote);
    return words.length === 1 && words.some((word) => !told.has(word));
  });
}

/** A quote that shares no word with what the model was told talks about another sentence. */
function quotesElse({ text, known }: Checked): boolean {
  const told = new Set(needed(known, 'not-in-sentence').flatMap(wordsOf));
  return quotesIn(text).some((quote) => {
    const words = wordsOf(quote);
    return words.length > 0 && words.every((word) => !told.has(word));
  });
}

/** How many of the learner's words the other line keeps, from 0 to 1. */
export function sharedWords(line: string, better: string): number {
  const wanted = wordsOf(line);
  const left = wordsOf(better);
  const kept = wanted.filter((word) => {
    const at = left.indexOf(word);
    if (at !== -1) left.splice(at, 1);
    return at !== -1;
  });
  return wanted.length === 0 ? 0 : kept.length / wanted.length;
}

function lineOf({ line }: Checked, guard: GuardName): string {
  return needed(line, guard) ?? '';
}

/** true: the text falls. */
const FALLS = {
  empty: ({ text }) => wordsOf(text).length === 0,
  'think-tags': ({ text }) => THINK_TAGS.test(text),
  markup: ({ text }) => MARKS.test(text),
  'wrong-language': isOtherLanguage,
  'too-long': ({ text, maxWords }) => text.trim().split(/\s+/u).length > maxWords,
  'new-number': hasNewNumber,
  verdict: ({ text, lang }) => JUDGES_THE_LEARNER[lang].test(text),
  repeat: repeats,
  'against-verdict': isAgainstVerdict,
  'unknown-form': hasUnknownForm,
  'not-in-sentence': quotesElse,
  'length-ratio': ({ text, source }) => hasWrongLength(needed(source, 'length-ratio'), text),
  'no-such-line': ({ line }) => needed(line, 'no-such-line') === null,
  same: (checked) => normalise(checked.text, checked.lang) === normalise(lineOf(checked, 'same'), checked.lang),
  'too-far': (checked) => sharedWords(lineOf(checked, 'too-far'), checked.text) < MIN_SHARED_WORDS,
} satisfies Record<GuardName, (checked: Checked) => boolean>;

/** null: nothing against showing the text. */
export function firstFailure(guards: readonly GuardName[], checked: Checked): GuardName | null {
  return guards.find((guard) => FALLS[guard](checked)) ?? null;
}

/** The most words that a text of a move may have. The prompts ask for less, so this stops only a model that runs on. */
export const MAX_WORDS = {
  'talk-scene': 40,
  'talk-free': 40,
  'ask-word': 160,
  'ask-sentence': 160,
  'ask-rule': 180,
  'explain-miss': 130,
  'second-look': 60,
  corrections: 30,
  'week-lesson': 260,
  'sentence-parts': 120,
  'more-examples': 40,
  'second-translation': 300,
} as const satisfies Record<TutorMove, number>;

export interface ProseToCheck {
  move: TutorMove;
  /** The guards of the row of the table. */
  guards: readonly GuardName[];
  /** All that would be shown so far. */
  text: string;
  explainIn: ExplainLang;
  /** What the model was told. */
  facts: readonly string[];
}

/** The guards of an answer in the explanation language, while it streams or when it is whole. */
export function checkProse({ move, guards, text, explainIn, facts }: ProseToCheck): GuardName | null {
  return firstFailure(guards, { text, lang: explainIn, isProse: true, maxWords: MAX_WORDS[move], known: facts });
}

/** The guards as createTutor takes them. Every one looks at the whole text so far, so the newest sentence is in it. */
export const checkText: CheckText = (input) => checkProse(input);

const OUTER_QUOTES = /^["“„«](.*)["”“»]$/su;

/** One line of plain text, without the quotes that a model puts around it. */
export function oneLine(text: string): string {
  return text.replaceAll(/\s+/gu, ' ').trim().replace(OUTER_QUOTES, '$1').trim();
}

/** Models mark a word with stars or backticks also when they are asked for quotes. */
const EMPHASIS = /(\*\*|\*|`)(?=\S)([^*`\n]+?)(?<=\S)\1/gu;

export function starsToQuotes(text: string): string {
  return text.replaceAll(EMPHASIS, '"$2"').replaceAll('""', '"');
}
