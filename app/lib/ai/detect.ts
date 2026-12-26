/**
 * Which language a text is in, without a server and without a model (design 7).
 * Function words carry sentences. Letters and word endings carry short input.
 */
import { LANGS, type Lang } from '#app/lib/lang';

export interface Detection {
  lang: Lang;
  second: Lang;
  sure: boolean;
  margin: number;
}

export interface DetectOptions {
  /** Exact headword hits in the local word list, per language. */
  hits?: Partial<Record<Lang, number>>;
  /** Loses a tie: a reader mostly types the language that is not the one of the interface. */
  ui?: Lang;
}

function words(list: string): ReadonlySet<string> {
  return new Set(list.split(' '));
}

const FUNCTION_WORDS = {
  en: words(
    'the a an and or but is are was were be been am i you he she it we they my your his her its our their this that these those of in on at to for from with by as not no yes do does did have has had will would can could should there what where when who how why which if so too very more me him us them about into than then just please here some any out up',
  ),
  de: words(
    'der die das den dem des ein eine einen einem einer eines und oder aber ist sind war waren sein bin bist ich du er sie es wir ihr mein dein sein unser euer dieser diese dieses nicht kein keine ja nein von in im am an auf zu zum zur mit für aus bei nach über unter vor was wo wann wer wie warum welche wenn so auch sehr mehr mich dich mir dir uns euch ihm ihn ihnen habe hat haben hatte wird werden kann können muss möchte will bitte hier noch schon gibt dass als doch nur',
  ),
  es: words(
    'el la los las un una unos unas y o pero es son era eran ser estar está están estoy soy eres yo tú él ella nosotros ellos mi tu su mis tus sus este esta esto estos no sí de del en a al con por para sin sobre que qué dónde cuándo quién cómo cuál si muy más me te se nos le les lo hay tengo tiene tienes ha he has puede quiero favor aquí también ya como cuando porque',
  ),
  tr: words(
    'bir ve veya ama bu şu o ben sen biz siz onlar benim senin onun bizim sizin değil evet hayır var yok mı mi mu mü ne nerede neden kim nasıl hangi eğer çok daha da de ile için gibi kadar en her şey bana sana ona bizi beni seni mısın misin musun müsün lütfen burada bugün yarın dün şimdi sonra önce olarak oldu ki',
  ),
} satisfies Record<Lang, ReadonlySet<string>>;

/** Letters that point at one language. ö and ü are shared by German and Turkish and count less. */
const OWN_LETTERS = {
  en: null,
  tr: /[ğışçĞİŞÇ]/gu,
  es: /[ñ¿¡áíóúÑ]/gu,
  de: /[ßäÄ]/gu,
} satisfies Record<Lang, RegExp | null>;
const SHARED_LETTERS = /[öüÖÜ]/u;

const ENDINGS = {
  en: /(?:ing|tion|ness|ould|ght|ly|n't|'s|'re|'ll|'m|'ve)$/u,
  de: /(?:ung|keit|heit|lich|isch|chen|sch|cht|tz|ck|en|er|te|st)$/u,
  es: /(?:ción|dad|mente|ando|iendo|ado|ido|os|as|ar|ir|amos|emos)$/u,
  tr: /(?:lar|ler|dır|dir|dur|dür|yor|yorum|yorsun|mak|mek|lık|lik|luk|lük|dan|den|tan|ten|ım|im|um|üm|sın|sin|dı|di|du|dü|ca|ce)$/u,
} satisfies Record<Lang, RegExp>;

const STARTS = {
  tr: null,
  en: /^(?:wh|th|kn|wr|sh)/u,
  de: /^(?:sch|ge|ver|be|zw|pf|zu)/u,
  es: /^(?:qu|gu|ll|ch|es[ptc])/u,
} satisfies Record<Lang, RegExp | null>;

type Scores = Record<Lang, number>;

function tokens(text: string, locale: Lang): string[] {
  return text
    .toLocaleLowerCase(locale)
    .normalize('NFC')
    .split(/[^\p{L}']+/u)
    .filter(Boolean);
}

function scoreWord(scores: Scores, lang: Lang, word: string): void {
  if (FUNCTION_WORDS[lang].has(word)) {
    // A short word is a weaker sign. For Turkish, two letters are still short (bu, ve, de).
    const shortLength = lang === 'tr' ? 2 : 1;
    scores[lang] += word.length <= shortLength ? 1 : 2;
  }
  if (word.length <= 3) return;
  if (ENDINGS[lang].test(word)) scores[lang] += 0.5;
}

function scoreWords(scores: Scores, text: string): number {
  const plain = tokens(text, 'en');
  // Turkish has its own small i, so its word list is compared with its own lower case.
  const turkish = tokens(text, 'tr');
  for (const [index, word] of plain.entries()) {
    for (const lang of LANGS) {
      scoreWord(scores, lang, lang === 'tr' ? (turkish[index] ?? word) : word);
      if (word.length > 3 && STARTS[lang]?.test(word) === true) scores[lang] += 0.5;
    }
    if (/[wxq]/u.test(word)) scores.tr -= 1;
    if (word.includes('w')) scores.es -= 1;
  }
  return plain.length;
}

function scoreLetters(scores: Scores, text: string): void {
  for (const lang of LANGS) {
    const pattern = OWN_LETTERS[lang];
    if (pattern === null) continue;
    scores[lang] += 3 * Math.min(3, text.match(pattern)?.length ?? 0);
  }
  if (!SHARED_LETTERS.test(text)) return;
  scores.de += 1.5;
  scores.tr += 1.5;
}

export function detectLanguage(text: string, { hits = {}, ui = 'en' }: DetectOptions = {}): Detection {
  const scores = { en: 0, de: 0, es: 0, tr: 0 } satisfies Scores;
  const count = scoreWords(scores, text);
  scoreLetters(scores, text);
  for (const lang of LANGS) scores[lang] += 3 * (hits[lang] ?? 0);

  const order: readonly Lang[] = ['en', 'de', 'es', 'tr'];
  const [first = 'en', second = 'de'] = order.toSorted(
    (a, b) => scores[b] - scores[a] || Number(a === ui) - Number(b === ui),
  );
  const margin = scores[first] - scores[second];
  const needed = count <= 2 ? 2 : 1.5;
  return { lang: first, second, sure: scores[first] > 0 && margin >= needed, margin };
}
