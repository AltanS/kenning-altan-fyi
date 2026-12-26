/** What a line of a scene looks like to code: its sentences, whether it asks something, whether it says no. */
import { pieces } from '#app/lib/ai/translate/segment';
import type { Lang } from '#app/lib/lang';
import { baseLetters, unmarked } from '#app/lib/tutor/check/normalise';

/** Two texts with the same key read the same, whatever the case, the marks and the end signs are. */
export function keyOf(text: string, lang: Lang): string {
  // Word by word: over a whole line `unmarked` also takes the spaces out.
  const words = baseLetters(text, lang)
    .split(' ')
    .map((word) => unmarked(word, lang));
  return words
    .join(' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function wordsOf(text: string, lang: Lang): string[] {
  return keyOf(text, lang).split(' ').filter(Boolean);
}

/** After "2 Euro 50." and "um 10:15." a new sentence starts, though a German "50." also reads as "fiftieth". */
const AFTER_AMOUNT = /(?<=(?:euros?|cent|pounds?|lira|\d:)\s?\d{1,3}\.)\s+/iu;

export function sentencesOf(text: string, lang: Lang): string[] {
  return pieces(text, lang)
    .filter((piece) => piece.kind === 'mt')
    .flatMap((piece) => piece.text.split(AFTER_AMOUNT));
}

/** Without the last sentence when the token limit cut it in the middle. */
export function withoutCutEnd(text: string, lang: Lang): string {
  const all = sentencesOf(text, lang);
  return (/[.!?…]["”»)]?$/u.test(text.trim()) ? all : all.slice(0, -1)).join(' ');
}

/** In the letters of `keyOf`. A learner often leaves the question mark out. */
const ASKS_FOR_SOMETHING = {
  de: /^(und |aber |also |entschuldigung )?(was|wer|wen|wem|wie|wieviel|wo|wohin|woher|wann|warum|welche[rsnm]?)\b/,
  en: /^(and |but |so |sorry |excuse me )?(what|who|how|where|when|why|which)\b/,
  es: /^(y |pero |perdon |perdone )?(que|quien|quienes|como|donde|cuando|cuanto|cuanta|cuantos|cuantas|cual|cuales|por que|a que|en que|de que|de donde|hasta cuando)\b/,
  tr: /\b(ne|neler|nasil|nerede|nereye|nereden|nerelisin|nerelisiniz|kim|kac|kaca|hangi|hangisi|neden|niye|ne kadar|ne zaman)\b/,
} satisfies Record<Lang, RegExp>;

/** In the letters of `keyOf`. */
const HOW_ARE_YOU = {
  de: /\bwie geht( es|s)\b/,
  en: /\bhow (are|re) you( doing| today)?$/,
  es: /\b(como estas?|que tal|como te va|como le va)\b/,
  tr: /\b(nasilsin\w*|ne haber|naber)\b/,
} satisfies Record<Lang, RegExp>;

export function asksHowYouAre(sentence: string, lang: Lang): boolean {
  return HOW_ARE_YOU[lang].test(keyOf(sentence, lang));
}

/** true for "Was kostet das" and "Ne kadar?", where "Gern." is no answer. "Gut, danke!" is one to "Wie geht es dir?". */
export function asksForSomething(line: string, lang: Lang): boolean {
  return sentencesOf(line, lang).some(
    (sentence) =>
      isQuestion(sentence, lang) &&
      ASKS_FOR_SOMETHING[lang].test(keyOf(sentence, lang)) &&
      !asksHowYouAre(sentence, lang),
  );
}

export function isQuestion(sentence: string, lang: Lang): boolean {
  return (
    sentence.includes('?') || (lang !== 'tr' && lang !== 'es' && ASKS_FOR_SOMETHING[lang].test(keyOf(sentence, lang)))
  );
}

/** "It is cold, isn't it?" asks for a nod and for nothing else. */
const TAG = {
  de: /,\s*(oder|nicht wahr|nicht|ja|gell)\s*\?\s*$/iu,
  en: /,\s*(is|are|was|were|do|does|did|can|has|have|will|would)(n['’]t)?\s+(it|you|they|we|he|she)\s*\?\s*$/iu,
  es: /,\s*¿\s*(verdad|no|a que sí)\s*\?\s*$/iu,
  tr: /\sdeğil mi\s*\?\s*$/iu,
} satisfies Record<Lang, RegExp>;

export function asksForNod(sentence: string, lang: Lang): boolean {
  return TAG[lang].test(sentence);
}

/** "Ist das mit Frühstück?", "Is it included?" In the letters of `keyOf`. */
const HOW_IT_IS = {
  de: /^(und |aber |dann )?(ist|sind)\b|\b(inklusive|inbegriffen)\b/,
  en: /^(and |but |so )?(is|are)\b|\bincluded\b/,
  es: /^(y |pero )?(es|son|esta|estan)\b|\binclui\w*/,
  tr: /\bdahil\b/,
} satisfies Record<Lang, RegExp>;

/** It asks how a thing is, so it takes nothing. */
export function asksHowItIs(sentence: string, lang: Lang): boolean {
  return isQuestion(sentence, lang) && HOW_IT_IS[lang].test(keyOf(sentence, lang));
}

export function hasQuestion(line: string, lang: Lang): boolean {
  return sentencesOf(line, lang).some((sentence) => isQuestion(sentence, lang));
}

/** "Drinnen oder draußen?" In the letters of `keyOf`. Turkish says it with two question words. */
const CHOICE = {
  de: /\boder\b/,
  en: /\bor\b/,
  es: /\b[ou]\b/,
  tr: /\b(yoksa|m[iu]\w* .*\bm[iu]\w*)\b/,
} satisfies Record<Lang, RegExp>;

export function offersChoice(sentence: string, lang: Lang): boolean {
  return CHOICE[lang].test(keyOf(sentence, lang));
}

/** "Nein, mit Karte bitte." orders the card. Only a "no" with a mark after it is such an opener. */
const OPENING_NO = /^\s*(nein|no|nope|hayır)\s*[,.!;:]\s*/iu;
const NEGATION = {
  de: /\b(nicht|nichts|kein\w*|ohne|nie|niemals|weder)\b/,
  // A learner leaves the apostrophe out, and `keyOf` writes "dont" as "donot".
  en: /\b(not|no|never|nothing|none|neither|without|(do|does|did|can|will|is|are|was|would|could)not)\b/,
  es: /\b(no|nunca|jamas|nada|ni|ningun\w*|sin|tampoco)\b/,
  // The verb carries it: istemiyorum, almam, olmaz, istemedim, gelmeyecegim, olmasin. "Tamam" only looks like one.
  tr: /\b(?!tamam\b)(degil\w*|yok|yoktu|\w+m[iu]yor\w*|\w+m(em|am|ez|az|eyiz|ayiz)|\w+m[ae]z(sin|siniz|lar|ler)|\w+m[ae]d[iu](m|n|k|niz|lar|ler)?|\w+m[ae]y[ae]c[ae][kg]\w*|\w+m[ae]sin)\b/,
} satisfies Record<Lang, RegExp>;

/** They hold a "no" and mean yes, or nothing at all. In the letters of `keyOf`. */
const NO_REAL_NEGATION = {
  de: /\b(nicht wahr|oder nicht|warum nicht|nicht nur|(gar )?kein problem)\b/g,
  en: /\b((is|are|do|does|can) not (it|you|we|they)$|why not|not only|no problem)/g,
  es: /\b(por que no|no solo|no hay problema|ningun problema|sin problema)\b/g,
  tr: /\b(degil mi|neden olmasin|(sorun|problem|onemli) (degil|yok))\b/g,
} satisfies Record<Lang, RegExp>;

function negationIn(text: string, lang: Lang): RegExpExecArray | null {
  return NEGATION[lang].exec(keyOf(text.replace(OPENING_NO, ''), lang).replace(NO_REAL_NEGATION[lang], ' ').trim());
}

export function hasNegation(sentence: string, lang: Lang): boolean {
  return negationIn(sentence, lang) !== null;
}

/** "nicht am Sonntag" refuses its own words, "I can't come" also what stood before it. */
export function startsWithNegation(clause: string, lang: Lang): boolean {
  return negationIn(clause, lang)?.index === 0;
}

/** "Danke, das war sehr freundlich!" In the letters of `keyOf`. */
const THANKS = {
  de: /^(oh )?((vielen|schonen|herzlichen|besten) dank|danke)\b/,
  en: /^(oh )?(thanks|thank you|many thanks)\b/,
  es: /^(muchas |muchisimas )?gracias\b/,
  tr: /^(cok )?(tesekkur\w*|sag ?ol\w*)\b/,
} satisfies Record<Lang, RegExp>;

export function startsWithThanks(line: string, lang: Lang): boolean {
  return THANKS[lang].test(keyOf(line, lang));
}

/** Words that open a line and say nothing about the scene. In the letters of `keyOf`. */
const OPENERS = {
  de: 'ja nein gern gerne sehr naturlich klar gut schon super toll danke vielen dank bitte okay ok alles stimmt genau prima freut mich ach so aha oh das tut mir leid schade idee gute',
  en: 'yes no sure of course great okay ok thanks thank you lovely nice good right certainly absolutely oh i see please very well perfect m am sorry to hear that idea what a',
  es: 'si no claro por supuesto muy bien vale gracias perfecto de acuerdo que encantada encantado genial estupendo ah bueno mucho gusto lo siento buena idea',
  tr: 'evet hayir tabii tabi ki elbette buyurun tamam peki olur guzel cok ne tesekkurler tesekkur ederim memnun oldum harika iyi gecmis olsun uzgunum fikir',
} satisfies Record<Lang, string>;
const OPENER_WORDS = {
  de: new Set(OPENERS.de.split(' ')),
  en: new Set(OPENERS.en.split(' ')),
  es: new Set(OPENERS.es.split(' ')),
  tr: new Set(OPENERS.tr.split(' ')),
} satisfies Record<Lang, Set<string>>;

const YES_OR_NO = {
  de: ['ja', 'nein', 'doch'],
  en: ['yes', 'no', 'yeah'],
  es: ['si', 'no', 'claro'],
  tr: ['evet', 'hayir', 'tabii'],
} satisfies Record<Lang, string[]>;

export function saysYesOrNo(sentence: string, lang: Lang): boolean {
  const [first] = wordsOf(sentence, lang);
  return first !== undefined && YES_OR_NO[lang].includes(first);
}

export function isOpener(sentence: string, lang: Lang): boolean {
  return !sentence.includes('?') && wordsOf(sentence, lang).every((word) => OPENER_WORDS[lang].has(word));
}

/** Words that stand in every second sentence, so sharing one means nothing. In the letters of `keyOf`. */
const COMMON = new Set(
  [
    'haben habe hast sind bist wird kann konnen eine einen einem einer nicht auch noch hier dann dass mochte mochten bitte euro ihre ihren mein meine dein deine sehr',
    'have has with that this there your what would like will from they them here pounds pound please much many does very',
    'para pero esta este esto tiene tienes tengo puede puedo quiere quiero algo aqui euros favor mucho como donde cuando cuanto',
    'icin daha burada sonra kadar nasil nerede istiyorum istiyor lira lutfen benim sizin senin',
  ].flatMap((words) => words.split(' ')),
);
const SHORTEST = 4;
/** They say nothing about a thing: three letters, or "good" and "better". "Bus" and "Tee" do. */
const SMALL = new Set(
  [
    'ich sie wir ihr der die das den dem ein und ist bin bei mit aus zum zur vor fur auf nur ihn mir uns man gut besser lieber',
    'the and you for are can yes she him her his our out not but too all one get let its was good better fine',
    'con una los las por mis tus del mas muy soy voy que hay sin bien mejor',
    'ben sen bir var yok biz siz icin ama cok evet daha olur iyi guzel tamam',
  ].flatMap((words) => words.split(' ')),
);
/** Endings differ, the start of a word does not: "Wohnung" and "Wohnungen", "çöp" and "çöpü". */
const COMPARED = 5;

function contentWords(text: string, lang: Lang): string[] {
  return wordsOf(text, lang)
    .filter((word) => word.length >= SHORTEST && !COMMON.has(word))
    .map((word) => word.slice(0, COMPARED));
}

/** The starts of the words that can tell two answers apart, "Bus" and "Fuß" too. */
export function tellingWords(text: string, lang: Lang): Set<string> {
  const telling = wordsOf(text, lang).filter((word) => word.length > 2 && !SMALL.has(word) && !COMMON.has(word));
  return new Set(telling.map((word) => word.slice(0, COMPARED)));
}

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
export function namesUnknownThing(opts: { question: string; answer: string; known: string; lang: Lang }): boolean {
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

/** How many words that carry meaning stand in both texts. */
export function sharedWords(a: string, b: string, lang: Lang): number {
  const known = new Set(contentWords(b, lang));
  return new Set(contentWords(a, lang).filter((word) => known.has(word))).size;
}
