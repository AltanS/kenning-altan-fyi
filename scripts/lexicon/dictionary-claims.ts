/**
 * What the word list claims about a word, as tags of LanguageTool's dictionaries: "die Küche" claims that
 * Küche is SUB:NOM:SIN:FEM. The dictionaries know gender, plural and verb forms, so a claim they
 * do not confirm is either a mistake in the list or a gap in the dictionary. The author reads each one.
 */
import type { Concept } from '#app/lib/dictionary/contracts';
import { plain } from '#app/lib/lang';
import { type InventoryRow, parseLemma } from './source.ts';

/** The languages with a dictionary. Turkish forms go through Zemberek in "content check". */
export const TAGGED = ['de', 'es', 'en'] as const;
export type TaggedLang = (typeof TAGGED)[number];

export interface Claim {
  id: string;
  lang: TaggedLang;
  /** "article", or the slot of the form. */
  slot: string;
  /** One word: the noun of a phrase, or the finite verb. */
  word: string;
  /** The Spanish tagger drops readings of a bare word (vaca is only a verb). One word in front brings the noun or the adjective back. */
  before?: string;
  tag: RegExp;
}

/** What the tagger is asked: the word, after the word in front of it. */
export const askedAs = (claim: Claim): string => (claim.before === undefined ? claim.word : claim.before + ' ' + claim.word);

/** The tags of each asked text, without the lemmas. */
export type Readings = ReadonlyMap<string, readonly string[]>;

const DE_GENDER = new Map(Object.entries({ m: 'MAS', f: 'FEM', n: 'NEU' }));
const ES_GENDER = new Map(Object.entries({ m: 'M', f: 'F' }));

const TAGS = {
  de: new Map(
    Object.entries({
      'noun.dat.pl': /^SUB:DAT:PLU/u,
      'noun.acc.sg': /^SUB:AKK:SIN/u,
      'verb.pres.ich': /^VER:(?:AUX:|MOD:)?1:SIN:PRÄ/u,
      'verb.pres.du': /^VER:(?:AUX:|MOD:)?2:SIN:PRÄ/u,
      'verb.pres.er': /^VER:(?:AUX:|MOD:)?3:SIN:PRÄ/u,
      'verb.pres.wir': /^VER:(?:AUX:|MOD:)?1:PLU:PRÄ/u,
      'verb.pres.ihr': /^VER:(?:AUX:|MOD:)?2:PLU:PRÄ/u,
      'verb.pres.sie': /^VER:(?:AUX:|MOD:)?3:PLU:PRÄ/u,
      'verb.part': /PA2/u,
    }),
  ),
  es: new Map(
    Object.entries({
      'noun.pl': /^N.[MFC][PN]/u,
      'adj.f': /^(?:[AD]..[FC][SN]|V.P00SF)/u,
      'adj.pl': /^(?:[AD]..[MC][PN]|V.P00PM)/u,
      'adj.f.pl': /^(?:[AD]..[FC][PN]|V.P00PF)/u,
      'verb.pres.yo': /^V.IP1S/u,
      'verb.pres.tu': /^V.IP2S/u,
      'verb.pres.el': /^V.IP3S/u,
      'verb.pres.nosotros': /^V.IP1P/u,
      'verb.pres.vosotros': /^V.IP2P/u,
      'verb.pres.ellos': /^V.IP3P/u,
      'verb.indef.yo': /^V.IS1S/u,
      'verb.indef.tu': /^V.IS2S/u,
      'verb.indef.el': /^V.IS3S/u,
      'verb.indef.nosotros': /^V.IS1P/u,
      'verb.indef.vosotros': /^V.IS2P/u,
      'verb.indef.ellos': /^V.IS3P/u,
      'verb.part': /^V.P00SM/u,
      'verb.ger': /^V.G/u,
    }),
  ),
  en: new Map(
    Object.entries({
      'noun.pl': /^NNP?S/u,
      'adj.comp': /^(?:JJR|RBR)/u,
      'adj.sup': /^(?:JJS|RBS)/u,
      'verb.pres.she': /^VBZ/u,
      'verb.ing': /^VBG/u,
      'verb.past': /^VBD/u,
      'verb.part': /^VBN/u,
    }),
  ),
} satisfies Record<TaggedLang, Map<string, RegExp>>;

/** "sin" fits every noun and "muy" every adjective, in both genders and numbers, so they prove nothing by themselves. */
const ES_BEFORE = new Map(Object.entries({ noun: 'sin', adj: 'muy' }));

const ES_PRONOUN = /^(?:me|te|se|nos|os) /u;

/** The word that carries the form: cepillos (de dientes), washing machines, (me) lavo, komme (mit), (ins Bett) gegangen. */
function carrier(form: string, lang: TaggedLang, pos: string, slot: string): string {
  const words = form.replace(lang === 'es' && pos === 'verb' ? ES_PRONOUN : /^$/u, '').split(' ');
  const isLast = (lang === 'en' && pos === 'noun') || (lang === 'de' && slot === 'part');
  return (isLast ? words.at(-1) : words[0]) ?? form;
}

function nounTag(lang: TaggedLang, gender: string | undefined, number: 'one' | 'many'): RegExp | undefined {
  if (lang === 'de') {
    const code = gender === undefined ? '' : DE_GENDER.get(gender);
    return new RegExp('^SUB:NOM:' + (number === 'one' ? 'SIN' : 'PLU') + ':' + code, 'u');
  }
  const code = ES_GENDER.get(gender ?? '');
  return lang === 'es' && code !== undefined ? new RegExp('^N.[' + code + 'C][' + (number === 'one' ? 'S' : 'P') + 'N]', 'u') : undefined;
}

/** The article in the inventory, for all three bands: band 3 has no entries yet, but it has articles. */
export function articleClaims(row: InventoryRow): Claim[] {
  if (row.pos !== 'noun') return [];
  return (['de', 'es'] as const).flatMap((lang): Claim[] => {
    const { lemma, gender, isPluralOnly } = parseLemma(row[lang], lang, true);
    if (gender === undefined) return [];
    const tag = nounTag(lang, gender, isPluralOnly ? 'many' : 'one');
    return tag === undefined ? [] : [{ id: row.id, lang, slot: 'article', word: carrier(lemma, lang, 'noun', 'article'), before: lang === 'es' ? ES_BEFORE.get('noun') : undefined, tag }];
  });
}

/** The forms of an entry, and for a German noun without acc.sg that the accusative is the lemma. */
export function formClaims(concept: Concept): Claim[] {
  return TAGGED.flatMap((lang) => {
    const { lemma, gender, forms, article } = concept.words[lang];
    // can and must are no verbs for all four languages, but their German and Spanish forms are.
    const isVerb = Object.keys(forms).some((slot) => slot.startsWith('pres.'));
    const pos = isVerb ? 'verb' : concept.pos;
    const claims = Object.entries(forms).flatMap(([slot, form]): Claim[] => {
      const tag = lang === 'de' && pos === 'noun' && slot === 'pl' ? nounTag(lang, gender, 'many') : TAGS[lang].get(pos + '.' + slot);
      const before = lang === 'es' ? ES_BEFORE.get(pos) : undefined;
      return tag === undefined ? [] : [{ id: concept.id, lang, slot, word: carrier(plain(form), lang, pos, slot), before, tag }];
    });
    const isPlainAccusative = lang === 'de' && pos === 'noun' && gender !== undefined && article !== undefined && forms['acc.sg'] === undefined;
    return isPlainAccusative ? claims.concat({ id: concept.id, lang, slot: 'acc.sg is the lemma', word: lemma, tag: /^SUB:AKK:SIN/u }) : claims;
  });
}

export interface Comparison {
  /** The dictionary knows the word, and not like this. */
  differences: Claim[];
  /** The dictionary does not know the word. */
  unknown: Claim[];
}

export function compare(claims: readonly Claim[], readings: Readings): Comparison {
  const open = claims.filter((claim) => !(readings.get(askedAs(claim)) ?? []).some((tag) => claim.tag.test(tag)));
  const isKnown = (claim: Claim): boolean => (readings.get(askedAs(claim)) ?? []).length > 0;
  return { differences: open.filter(isKnown), unknown: open.filter((claim) => !isKnown(claim)) };
}
