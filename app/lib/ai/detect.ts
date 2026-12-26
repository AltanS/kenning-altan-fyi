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
  /**
   * false: a text of three words or more that looks like a language Kenning does not have. `lang` still names
   * the nearest of the four. A shorter text is always true: it is too little to say that.
   */
  known: boolean;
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

/**
 * Languages Kenning does not have, only to tell that a text is none of its four. Words that are also common in
 * one of the four are left out, so they never count against it.
 */
const FOREIGN = {
  fr: {
    words: words(
      "le les un une des du je tu il nous vous ils elle est sont suis c'est j'ai s'il qu'il n'est d'un l'on pas plus très avec pour dans sur chez mais ou où quand qui quoi ça cette ces mon ton voudrais veux peux pouvez bonjour merci plaît aujourd'hui demain beaucoup aussi être avoir fait",
    ),
    letters: /[àâêëîïôùûœ]/gu,
  },
  it: {
    words: words(
      'il gli che non sono sei siamo siete della dello degli nella questo questa quello vorrei voglio posso puoi grazie buongiorno per favore anche molto dove quando perché più oggi domani io lui lei noi voi loro ho hai abbiamo stazione treno treni trova dei',
    ),
    letters: /[ìò]/gu,
  },
  pt: {
    words: words(
      'o os um uma não você eu ele ela nós eles são está estão tenho tem temos obrigado obrigada bom dia gostaria quero posso pode também muito onde quando porque mais hoje amanhã com do da dos das no na em ao pelo estação comboios gostava',
    ),
    letters: /[ãõ]/gu,
  },
  nl: {
    words: words(
      'ik je jij hij zij wij jullie het een niet ook maar naar voor bij uit van wat waar wie hoe graag wil kan kunt ben bent zijn heb hebt heeft alstublieft dank goedemorgen vandaag morgen deze dit dat geen nog wel heel',
    ),
    letters: /ĳ/gu,
  },
  pl: {
    words: words(
      'jest są nie tak się czy jak gdzie kiedy proszę dziękuję dzień dobry chciałbym chciałabym mogę jestem masz mam mamy dla przez przy bardzo jutro dzisiaj który która',
    ),
    letters: /[ąćęłńśźż]/gu,
  },
  nordic: {
    words: words(
      'jag jeg och og är er inte ikke det att at som på til till med för har kan vill vilja skulle kopp kaffe gerne gärna tack takk hej hvor var när når mycket meget',
    ),
    letters: /[åø]/gu,
  },
} satisfies Record<string, { words: ReadonlySet<string>; letters: RegExp }>;

const NON_LATIN = /[^\P{L}\p{Script=Latin}]/gu;
/** Fewer words than this are too little to call a language unknown. */
const WORDS_TO_JUDGE = 3;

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

function foreignScore(text: string, spoken: string[]): number {
  return Math.max(
    ...Object.values(FOREIGN).map(({ words: known, letters }) => {
      const hits = spoken.filter((word) => known.has(word));
      const fromWords = hits.reduce((sum, word) => sum + (word.length <= 1 ? 1 : 2), 0);
      return fromWords + 3 * Math.min(3, text.match(letters)?.length ?? 0);
    }),
  );
}

/** Without accents and Turkish or German letters, as many people type them. */
function bare(word: string): string {
  return word.normalize('NFD').replaceAll(/\p{M}/gu, '').replaceAll('ı', 'i').replaceAll('ß', 'ss');
}

const BARE_WORDS = Object.values(FUNCTION_WORDS).map((list) => new Set([...list].map(bare)));

/** How much speaks for the nearest of the four: the scores, with the word list, or words typed without marks. */
function ownScore(scores: Scores, spoken: string[]): number {
  const fromBare = BARE_WORDS.map((list) => 2 * spoken.filter((word) => list.has(bare(word))).length);
  return Math.max(...Object.values(scores), ...fromBare);
}

/**
 * Unknown only when a foreign language scores higher than all four. A short sentence of the four often carries
 * no sign at all ("Birds lay eggs"), so silence is no reason to refuse. In doubt it is known: a refused sentence
 * of the reader is worse than a foreign one that gets translated.
 */
function isKnown(text: string, scores: Scores): boolean {
  const spoken = tokens(text.replaceAll('’', "'"), 'en');
  const foreignLetters = text.match(NON_LATIN)?.length ?? 0;
  if (foreignLetters > (text.match(/\p{L}/gu)?.length ?? 0) / 2) return false;
  if (spoken.length < WORDS_TO_JUDGE) return true;
  return foreignScore(text, spoken) <= ownScore(scores, spoken);
}

export function detectLanguage(text: string, { hits = {}, ui = 'en' }: DetectOptions = {}): Detection {
  const scores = { en: 0, de: 0, es: 0, tr: 0 } satisfies Scores;
  const count = scoreWords(scores, text);
  scoreLetters(scores, text);
  for (const lang of LANGS) scores[lang] += 3 * (hits[lang] ?? 0);
  const known = isKnown(text, scores);

  const order: readonly Lang[] = ['en', 'de', 'es', 'tr'];
  const [first = 'en', second = 'de'] = order.toSorted(
    (a, b) => scores[b] - scores[a] || Number(a === ui) - Number(b === ui),
  );
  const margin = scores[first] - scores[second];
  const needed = count <= 2 ? 2 : 1.5;
  return { lang: first, second, sure: scores[first] > 0 && margin >= needed, margin, known };
}
