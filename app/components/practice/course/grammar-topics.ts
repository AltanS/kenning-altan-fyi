/**
 * What each unit of our courses is about, in the words of a grammar book. The title of a unit is an example, "Ich habe
 * gekocht, ich bin gegangen", and nobody who looks for the past tense types that.
 */

export type GrammarTopicId =
  | 'to-be'
  | 'present'
  | 'past'
  | 'future'
  | 'cases'
  | 'plural'
  | 'articles'
  | 'adjectives'
  | 'word-order'
  | 'questions'
  | 'negation'
  | 'modals'
  | 'separable'
  | 'reflexive'
  | 'infinitive'
  | 'possessives'
  | 'prepositions'
  | 'pronouns'
  | 'there-is'
  | 'to-have'
  | 'to-like';

/** The key of the name that the page shows, in "course". */
export const GRAMMAR_TOPICS = {
  'to-be': 'grammar.toBe',
  present: 'grammar.present',
  past: 'grammar.past',
  future: 'grammar.future',
  cases: 'grammar.cases',
  plural: 'grammar.plural',
  articles: 'grammar.articles',
  adjectives: 'grammar.adjectives',
  'word-order': 'grammar.wordOrder',
  questions: 'grammar.questions',
  negation: 'grammar.negation',
  modals: 'grammar.modals',
  separable: 'grammar.separable',
  reflexive: 'grammar.reflexive',
  infinitive: 'grammar.infinitive',
  possessives: 'grammar.possessives',
  prepositions: 'grammar.prepositions',
  pronouns: 'grammar.pronouns',
  'there-is': 'grammar.thereIs',
  'to-have': 'grammar.toHave',
  'to-like': 'grammar.toLike',
} as const satisfies Record<GrammarTopicId, string>;

/** Other names of a topic, in English and German. Whoever has a German school book may still read English here. */
export const TOPIC_WORDS = {
  'to-be': 'to be, sein, who I am',
  present: 'present tense, simple present, präsens, gegenwart, conjugation, konjugation, verb endings, verbendungen',
  past: 'past tense, past simple, preterite, perfect tense, yesterday, vergangenheit, vergangenheitsform, perfekt, präteritum, gestern',
  future: 'future tense, plans, tomorrow, zukunft, futur, pläne, morgen',
  cases: 'cases, declension, fälle, kasus, deklination',
  plural: 'plurals, mehrzahl, pluralform',
  articles: 'articles, gender, genus, artikel, geschlecht',
  adjectives: 'adjectives, agreement, adjektive, eigenschaftswörter',
  'word-order': 'word order, sentence structure, wortstellung, satzbau, satzstellung',
  questions: 'questions, question words, asking, fragen, fragewörter',
  negation: 'negation, negative, not, no, verneinung, negation, nicht, kein',
  modals: 'modal verbs, can, must, want, modalverben, können, müssen, wollen',
  separable: 'separable verbs, prefixes, trennbare verben, vorsilben',
  reflexive: 'reflexive verbs, daily routine, reflexive verben, tagesablauf',
  infinitive: 'infinitive, want to, infinitiv, grundform, wollen',
  possessives: 'possessives, possession, my, your, whose, possessivpronomen, besitz, mein, dein, wessen',
  prepositions: 'prepositions, präpositionen, verhältniswörter',
  pronouns: 'object pronouns, personal pronouns, objektpronomen, personalpronomen, fürwörter',
  'there-is': 'there is, there are, es gibt',
  'to-have': 'to have, haben, have to, müssen',
  'to-like': 'to like, likes, mögen, gefallen',
} as const satisfies Record<GrammarTopicId, string>;

export interface UnitGrammar {
  topics: readonly GrammarTopicId[];
  /** Names that hold for this unit and not for the whole topic: which case, which tense. */
  words?: string;
}

const UNIT_GRAMMAR = new Map<string, UnitGrammar>([
  ['de.a1.01', { topics: ['to-be'], words: 'heißen, name, introduce yourself, sich vorstellen' }],
  ['de.a1.02', { topics: ['present'], words: 'regular verbs, regelmäßige verben' }],
  ['de.a1.03', { topics: ['articles'], words: 'der die das, ein eine, nouns, nomen' }],
  ['de.a1.04', { topics: ['word-order', 'questions'], words: 'verb second, w-fragen' }],
  ['de.a1.05', { topics: ['cases'], words: 'accusative, akkusativ, direct object, wen oder was' }],
  ['de.a1.06', { topics: ['negation'] }],
  ['de.a1.07', { topics: ['modals'], words: 'möchten, may, should' }],
  ['de.a1.08', { topics: ['separable'] }],
  ['de.a1.09', { topics: ['possessives'] }],
  ['de.a1.10', { topics: ['cases', 'prepositions'], words: 'dative, dativ, indirect object, wem' }],
  [
    'de.a1.11',
    {
    topics: ['cases', 'prepositions'],
    words: 'accusative, akkusativ, dative, dativ, two-way prepositions, wechselpräpositionen, wo wohin',
    },
  ],
  ['de.a1.12', { topics: ['past'], words: 'participle, partizip, haben oder sein' }],

  ['en.a1.01', { topics: ['to-be'] }],
  ['en.a1.02', { topics: ['articles', 'plural'] }],
  ['en.a1.03', { topics: ['present'], words: 'third person, dritte person, he she it, das s' }],
  ['en.a1.04', { topics: ['questions', 'negation'], words: 'do does, present simple' }],
  ['en.a1.05', { topics: ['there-is'], words: 'some any, einige' }],
  ['en.a1.06', { topics: ['possessives'], words: 'genitive, genitiv, have got' }],
  ['en.a1.07', { topics: ['present'], words: 'present continuous, progressive, verlaufsform, ing form' }],
  ['en.a1.08', { topics: ['prepositions'], words: 'time and place, zeit und ort' }],
  ['en.a1.09', { topics: ['modals'] }],
  ['en.a1.10', { topics: ['past'], words: 'irregular verbs, unregelmäßige verben, was were' }],
  ['en.a1.11', { topics: ['past', 'questions', 'negation'] }],
  ['en.a1.12', { topics: ['future'], words: 'will, going to' }],

  ['es.a1.01', { topics: ['to-be'], words: 'ser' }],
  ['es.a1.02', { topics: ['articles', 'plural'] }],
  ['es.a1.03', { topics: ['adjectives'], words: 'describing, beschreiben' }],
  ['es.a1.04', { topics: ['present'], words: 'regular verbs, regelmäßige verben, no' }],
  ['es.a1.05', { topics: ['to-be'], words: 'ser estar, two verbs for to be' }],
  ['es.a1.06', { topics: ['there-is'], words: 'hay estar, places, orte' }],
  ['es.a1.07', { topics: ['to-have'], words: 'tener que, must, obligation' }],
  ['es.a1.08', { topics: ['future'], words: 'ir a, going to, directions, wohin' }],
  ['es.a1.09', { topics: ['to-like'], words: 'gustar' }],
  ['es.a1.10', { topics: ['reflexive', 'present'], words: 'stem change, stammwechsel, irregular verbs' }],
  ['es.a1.11', { topics: ['pronouns'], words: 'direct object, direktes objekt' }],
  ['es.a1.12', { topics: ['past'], words: 'indefinido, pretérito' }],

  ['tr.a1.01', { topics: ['plural'], words: 'vowel harmony, vokalharmonie' }],
  ['tr.a1.02', { topics: ['to-be', 'negation'], words: 'personal endings, değil' }],
  ['tr.a1.03', { topics: ['present', 'negation'], words: 'present continuous, yor' }],
  ['tr.a1.04', { topics: ['cases', 'there-is'], words: 'locative, lokativ, where, wo, var yok' }],
  ['tr.a1.05', { topics: ['cases'], words: 'dative, dativ, direction, where to, wohin, richtung' }],
  ['tr.a1.06', { topics: ['cases'], words: 'ablative, ablativ, where from, woher, herkunft' }],
  ['tr.a1.07', { topics: ['questions'], words: 'mi, yes or no' }],
  ['tr.a1.08', { topics: ['cases'], words: 'accusative, akkusativ, definite object, bestimmtes objekt' }],
  ['tr.a1.09', { topics: ['possessives'], words: 'possessive endings, possessivendungen' }],
  ['tr.a1.10', { topics: ['cases', 'possessives'], words: 'genitive, genitiv' }],
  ['tr.a1.11', { topics: ['past', 'negation'] }],
  ['tr.a1.12', { topics: ['infinitive'], words: 'istemek' }],
]);

const NONE: UnitGrammar = { topics: [] };

/** A unit that came with a newer course has no entry yet. Its title still finds it. */
export function grammarOf(unitId: string): UnitGrammar {
  return UNIT_GRAMMAR.get(unitId) ?? NONE;
}
