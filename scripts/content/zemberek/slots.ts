/** Slot ids of the word list and of form items, as Zemberek morphemes. */

const PERSONS = new Map(Object.entries({ '1sg': 'A1sg', '2sg': 'A2sg', '3sg': 'A3sg', '1pl': 'A1pl', '2pl': 'A2pl', '3pl': 'A3pl' }));

const NOUN = new Map(Object.entries({
  pl: 'Noun,A3pl',
  'acc.sg': 'Noun,A3sg,Acc',
  'dat.sg': 'Noun,A3sg,Dat',
  'loc.sg': 'Noun,A3sg,Loc',
  'abl.sg': 'Noun,A3sg,Abl',
  'gen.sg': 'Noun,A3sg,Gen',
  'poss.1sg': 'Noun,A3sg,P1sg',
  'poss.2sg': 'Noun,A3sg,P2sg',
  'poss.3sg': 'Noun,A3sg,P3sg',
  'poss.1pl': 'Noun,A3sg,P1pl',
  'poss.2pl': 'Noun,A3sg,P2pl',
  'poss.3pl': 'Noun,A3pl,P3pl',
  inf: 'Verb,Inf1,Noun,A3sg',
}));

/** The lemma of a verb slot is the infinitive. */
const VERB = new Map(Object.entries({ yor: 'Verb,Prog1', 'neg.yor': 'Verb,Neg,Prog1', past: 'Verb,Past', 'neg.past': 'Verb,Neg,Past' }));

/**
 * "question.2sg": the question particle with its person, after the asked word ("geliyor musun",
 * "yorgun musun"). The morphemes are those of the particle. null for another slot.
 */
export function questionMorphemes(slot: string): string | null {
  const ending = PERSONS.get(/^question\.([123](?:sg|pl))$/u.exec(slot)?.[1] ?? '');
  return ending === undefined ? null : `Ques,Pres,${ending}`;
}

/** The accepted morpheme strings for a slot, or null when the slot cannot be checked this way. */
export function slotMorphemes(slot: string): string[] | null {
  const noun = NOUN.get(slot);
  if (noun !== undefined) return [noun];
  const [, stem = '', person = ''] = /^(.*)\.([123](?:sg|pl))$/u.exec(slot) ?? [];
  const ending = PERSONS.get(person);
  if (ending === undefined) return null;
  const verb = VERB.get(stem);
  if (verb !== undefined) return [`${verb},${ending}`];
  if (stem !== 'be') return null;
  const full = `Noun,A3sg,Zero,Verb,Pres,${ending}`;
  return ending === 'A3sg' ? [full, 'Noun,A3sg'] : [full];
}

export function isVerbSlot(morphemes: string): boolean {
  return morphemes.startsWith('Verb,');
}
