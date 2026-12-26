/**
 * A second guard for "Explain this sentence". matchedParts only says that both sides of a part stand in their
 * sentences. These rules refuse matches that stand there and still teach something wrong. All pure.
 */
import { placeOf, wordsOf } from '#app/lib/ai/lm/guards';
import type { Lang } from '#app/lib/lang';

interface Side {
  lang: Lang;
  text: string;
  words: string[];
}

/** One line "part = part", as the places of its words in the two sentences. */
interface Part {
  sentence: number[];
  translation: number[];
}

interface Match {
  sentence: Side;
  translation: Side;
  parts: Part[];
}

/** The languages that Turkish is compared with in detail. */
type ArticleLang = 'de' | 'en';

interface TurkishPart {
  turkish: string[];
  other: string[];
  places: number[];
}

/** The same match, seen from the Turkish side. */
interface TurkishMatch {
  turkish: Side;
  otherLang: ArticleLang;
  parts: TurkishPart[];
}

const NEGATION = {
  de: /^(nein|nicht|nichts|kein\p{L}*|nie|niemals|ohne)$/u,
  en: /^(not|no|never|nothing|none|nobody|without|cannot|\p{L}+n't)$/u,
  es: /^(no|nunca|nada|nadie|sin|tampoco|ningún|ninguna|ninguno)$/u,
  // Negation is mostly a suffix: "sevmiyorum", "gitmez", "gelmedi", "görmemiş", "gitmeyin", "tuzsuz".
  tr: /^(hayır|değil\p{L}*|yok|yoktu|\p{L}+m[ıiuü]yor\p{L}*|\p{L}{2,}m(em|am|ez|az|eyiz|ayız|ezler|azlar|ezsin|azsın)|\p{L}+m[ae]d[ıi](m|n|k|niz|nız|ler|lar)?|\p{L}+m[ae]m[ıi]ş\p{L}*|\p{L}+m[ae]y[ıi]n(ız|iz)?|\p{L}+m[ae]y[ae]c[ae][kğ]\p{L}*|\p{L}+s[ıiuü]z)$/u,
} satisfies Record<Lang, RegExp>;

/** They look like a negative form and are none: "akşam" is the evening. */
const TURKISH_LOOKALIKES = new Set(['tamam', 'hamam', 'namaz', 'akşam', 'adam', 'hırsız', 'susuz', 'öksüz']);
/** "gitmem lazım" is "I have to go": before these words "-mem" is a noun with "my", not a "no". */
const NECESSITY = /^(lazım|gerek\p{L}*|şart|için)$/u;

/** Words that may stay without a part, because the other language often has no word for them. */
const SMALL_WORDS = {
  de: 'der die das den dem des ein eine einen einem einer eines ich du er sie es wir ihr mich dich sich uns euch mir dir ihm ihnen ist sind bin bist zu und da so ja auch denn mal doch',
  en: 'the a an i you he she it we they me him her us them is are am do does did to of and that there will',
  es: 'el la los las un una unos unas yo tú él ella nosotros ellos ellas usted ustedes me te se le les lo nos es son está están a de y que al del',
  tr: 'bir ben sen o biz siz onlar bu mı mi mu mü da de ve ki çok',
} satisfies Record<Lang, string>;

/** Forms of "to be", "to have" and the helping verbs. */
const AUXILIARY = {
  de: /^(bin|bist|ist|sind|seid|war|waren|wart|habe|hast|hat|haben|habt|hatte|hatten|kann|kannst|können|könnt|muss|musst|müssen|will|willst|wollen|möchte|möchtest|möchten|darf|dürfen|soll|sollen|gibt|wird|werden)$/u,
  en: /^(am|is|are|was|were|has|have|had|can|must|will|does|do|did|would|should|i'm|you're|he's|she's|it's|we're|they're)$/u,
} satisfies Record<ArticleLang, RegExp>;

// "an" is an article in English and a preposition in German.
const ARTICLE = {
  de: /^(der|die|das|ein|eine)$/u,
  en: /^(a|an|the)$/u,
} satisfies Record<ArticleLang, RegExp>;

const CONJUNCTION = /^(ve|ama|fakat|çünkü|ki|lütfen)$/u;
/** They end a clause inside the sentence: "Otobüsü kaçırdığım için geç kaldım." */
const AFTER_CLAUSE = /^(için|sonra|önce|beri)$/u;
const QUESTION_PARTICLE = /^(m[ıiuü](y[ıiuü][mz]|s[ıiuü]n([ıiuü]z)?|yd[ıiuü]\p{L}*)?)$/u;
const EXISTENCE = /^(var|yok)$/u;
const DATIVE_PRONOUN = /^(bana|sana|ona|bize|size|onlara)$/u;
/** With their endings, and "bence" for "I think". */
const TURKISH_PRONOUN =
  /^(ben|sen|biz|siz|onlar|o|on|ban|san)(a|u|i|ı|im|in|un|un|da|dan|ce|ca|de|den|e|la|ları|ların|lara)?$/u;
const SUBJECT_PRONOUN = /^(i|he|she|we|they|ich|du|er|wir)$/u;
const LOCATIVE = /\p{L}{2,}[dt][ae]$/u;
/** Words that end like a locative and are none: "oda" is a room. */
const NOT_LOCATIVE =
  /^(oda|hafta|nokta|usta|pasta|posta|harita|ortada|cadde|perde|gıda|madde|birlikte|işte|burada|orada|nerede|şurada|sade)$/u;
const GENITIVE = /[ıiuü]n$/u;
/** Shorter words with this ending are mostly no genitive: "için", "uzun". */
const MIN_GENITIVE_LENGTH = 5;

function isNegativeWord({ words, index, lang }: { words: string[]; index: number; lang: Lang }): boolean {
  const word = words[index];
  if (!NEGATION[lang].test(word)) return false;
  if (lang !== 'tr') return true;
  if (TURKISH_LOOKALIKES.has(word)) return false;
  return !(/m[ae]m$/u.test(word) && NECESSITY.test(words[index + 1] ?? ''));
}

function isNegative(side: Side, places: number[]): boolean {
  return places.some((index) => isNegativeWord({ words: side.words, index, lang: side.lang }));
}

/**
 * "kein Löffel = kaşık" loses the "no". When one whole sentence has no negation, the translation is free and
 * this is no fault: "De nada" is "You're welcome".
 */
function hasLostNegation({ sentence, translation, parts }: Match): boolean {
  const isInBoth = [sentence, translation].every((side) => isNegative(side, [...side.words.keys()]));
  if (!isInBoth) return false;
  return parts.some((part) => isNegative(sentence, part.sentence) !== isNegative(translation, part.translation));
}

/**
 * Small words that carry a part of the meaning and get lost between two lines: "at home = Zu Hause ist" and "Which
 * country = Aus welchem Land". Turkish has endings for them.
 */
const LINKS = [
  {
    de: /^(bin|bist|ist|sind|seid|war|waren)$/u,
    en: /^(am|is|are|was|were|i'm|you're|he's|she's|it's|we're|they're)$/u,
    es: /^(soy|eres|es|somos|son|estoy|estás|está|estamos|están|era|estaba|hay)$/u,
  },
  { de: /^(aus|von|vom)$/u, en: /^from$/u },
  { de: /^ohne$/u, en: /^without$/u, es: /^sin$/u },
] satisfies Partial<Record<Lang, RegExp>>[];

function countIn(side: Side, pattern: RegExp): number {
  return side.words.filter((word) => pattern.test(word)).length;
}

/** Each sentence has the word once, and no line holds both. With two of them nobody can say which belongs to which. */
function hasTornLink({ sentence, translation, parts }: Match): boolean {
  return LINKS.some((link: Partial<Record<Lang, RegExp>>) => {
    const here = link[sentence.lang];
    const there = link[translation.lang];
    if (here === undefined || there === undefined) return false;
    if (countIn(sentence, here) !== 1 || countIn(translation, there) !== 1) return false;
    return parts.some(
      (part) =>
        part.sentence.some((place) => here.test(sentence.words[place])) !==
        part.translation.some((place) => there.test(translation.words[place])),
    );
  });
}

function hasUnusedContent(side: Side, used: number[]): boolean {
  const small = new Set(SMALL_WORDS[side.lang].split(' '));
  return side.words.some((word, index) => !used.includes(index) && !small.has(word));
}

/**
 * One sentence is used up and the other still has a word with a meaning, so that meaning went into a wrong
 * part: "Gestern = Dün / war ich = evdeydim" leaves "zu Hause" over.
 */
function hasLeftover({ sentence, translation, parts }: Match): boolean {
  const inSentence = hasUnusedContent(
    sentence,
    parts.flatMap((part) => part.sentence),
  );
  const inTranslation = hasUnusedContent(
    translation,
    parts.flatMap((part) => part.translation),
  );
  return inSentence !== inTranslation;
}

/** The places of the words that end a clause: a mark or a conjunction follows. A question particle counts too. */
function clauseEnds(text: string): Set<number> {
  const ends = new Set<number>();
  let index = -1;
  for (const clause of text.split(/[,.!?;:]/u)) {
    let last: number | null = null;
    for (const word of wordsOf(clause)) {
      index += 1;
      if (QUESTION_PARTICLE.test(word) || AFTER_CLAUSE.test(word)) {
        ends.add(index);
        continue;
      }
      if (!CONJUNCTION.test(word)) {
        last = index;
        continue;
      }
      if (last !== null) ends.add(last);
    }
    if (last !== null) ends.add(last);
  }
  return ends;
}

/**
 * The Turkish verb and its "to be" stand at the end of a clause. "ist das Geschäft = dükkân" gives "ist" to a
 * word that cannot hold it.
 */
function hasStrayAuxiliary({ turkish, otherLang, parts }: TurkishMatch): boolean {
  const ends = clauseEnds(turkish.text);
  return parts.some(
    (part) =>
      part.other.some((word) => AUXILIARY[otherLang].test(word)) && !part.places.some((place) => ends.has(place)),
  );
}

/** "He often = sık sık": the "he" stands in the ending of the verb, or it is a word of its own. */
function hasStraySubject({ turkish, parts }: TurkishMatch): boolean {
  const ends = clauseEnds(turkish.text);
  return parts.some(
    (part) =>
      part.other.length > 1 &&
      part.other.some((word) => SUBJECT_PRONOUN.test(word)) &&
      !part.turkish.some((word) => TURKISH_PRONOUN.test(word)) &&
      !part.places.some((place) => ends.has(place)),
  );
}

/** "Bana = I": "bana lazım" is "I need", but "bana" alone is "to me". */
function hasDativeAsSubject({ parts }: TurkishMatch): boolean {
  return parts.some(
    ({ turkish, other }) =>
      turkish.length === 1 && other.length === 1 && DATIVE_PRONOUN.test(turkish[0]) && SUBJECT_PRONOUN.test(other[0]),
  );
}

function isLocative(word: string): boolean {
  return LOCATIVE.test(word) && !NOT_LOCATIVE.test(word);
}

/** "Bir yılda = A year": in a sentence with "var", the locative is "in a year", not the subject. */
function hasLocativeAsSubject({ otherLang, parts }: TurkishMatch): boolean {
  return parts.some(
    ({ turkish, other }) => ARTICLE[otherLang].test(other[0]) && isLocative(turkish[turkish.length - 1]),
  );
}

function isGenitive(word: string): boolean {
  return word.length >= MIN_GENITIVE_LENGTH && GENITIVE.test(word);
}

/** "Köpeğin = Der Hund": in "Köpeğin kulağı var" the first word is the owner, "of the dog". */
function hasGenitiveAsSubject({ otherLang, parts }: TurkishMatch): boolean {
  return parts.some(
    ({ turkish, other, places }) =>
      places[0] === 0 &&
      !turkish.some((word) => EXISTENCE.test(word)) &&
      isGenitive(turkish[turkish.length - 1]) &&
      ARTICLE[otherLang].test(other[0]),
  );
}

/** null: this pair has no detailed rules. */
function turkishMatchOf({ sentence, translation, parts }: Match): TurkishMatch | null {
  const isSentenceTurkish = sentence.lang === 'tr';
  const turkish = isSentenceTurkish ? sentence : translation;
  const other = isSentenceTurkish ? translation : sentence;
  if (turkish.lang !== 'tr' || (other.lang !== 'de' && other.lang !== 'en')) return null;
  return {
    turkish,
    otherLang: other.lang,
    parts: parts.map((part) => {
      const places = isSentenceTurkish ? part.sentence : part.translation;
      const otherPlaces = isSentenceTurkish ? part.translation : part.sentence;
      return {
        places,
        turkish: places.map((place) => turkish.words[place]),
        other: otherPlaces.map((place) => other.words[place]),
      };
    }),
  };
}

function hasTurkishFault(match: TurkishMatch): boolean {
  if (hasStrayAuxiliary(match) || hasStraySubject(match) || hasDativeAsSubject(match)) return true;
  if (!match.turkish.words.some((word) => EXISTENCE.test(word))) return false;
  return hasLocativeAsSubject(match) || hasGenitiveAsSubject(match);
}

/** null: a line has no place left. matchedParts sorts its lines, so a repeated word can go to another part. */
function partsOf(lines: string, sentence: Side, translation: Side): Part[] | null {
  const usedSentence = new Set<number>();
  const usedTranslation = new Set<number>();
  const parts: Part[] = [];
  for (const line of lines.split('\n')) {
    const [left, right] = line.split('=').map((side) => side.trim());
    const here = placeOf(left, sentence.words, usedSentence);
    const there = placeOf(right ?? '', translation.words, usedTranslation);
    if (here === null || there === null) return null;
    for (const place of here) usedSentence.add(place);
    for (const place of there) usedTranslation.add(place);
    parts.push({ sentence: here, translation: there });
  }
  return parts;
}

/** `lines` is the text that matchedParts passed for these two sentences. */
export function hasMisleadingPart(opts: {
  lines: string;
  sentence: string;
  translation: string;
  lang: Lang;
  translationLang: Lang;
}): boolean {
  const sentence = { lang: opts.lang, text: opts.sentence, words: wordsOf(opts.sentence) };
  const translation = { lang: opts.translationLang, text: opts.translation, words: wordsOf(opts.translation) };
  const parts = partsOf(opts.lines, sentence, translation);
  if (parts === null) return true;
  const match = { sentence, translation, parts };
  if (hasLostNegation(match) || hasTornLink(match) || hasLeftover(match)) return true;
  const turkish = turkishMatchOf(match);
  return turkish !== null && hasTurkishFault(turkish);
}
