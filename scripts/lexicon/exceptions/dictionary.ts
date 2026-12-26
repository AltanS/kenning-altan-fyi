/** Findings of dictionary.ts that are read and where the word list stays as it is. The key is what the check prints before the colon. */

export const DICTIONARY_IS_WRONG = new Map(
  Object.entries<string>({
    // Nobody says "zwei Stöcke" for two floors. The plural that people use is that of das Stockwerk.
    'floor.storey de pl': 'Stockwerke',
    // The tagger drops the noun or the verb of a word that is also something else: este, mañana, amanecer, como.
    'east es article': 'el este',
    'morning es article': 'la mañana',
    'sunrise es article': 'el amanecer',
    'eat es pres.yo': 'como',
    'better es f': 'mejor',
  }),
);

/** The dictionary has no such word, so the check proves nothing here. */
export const NOT_IN_THE_DICTIONARY = new Map(
  Object.entries<string>({
    'napkin de article': 'die Serviette',
    'platform de article': 'der Bahnsteig',
    'platform de pl': 'Bahnsteige',
    'platform de dat.pl': 'Bahnsteigen',
    'platform de acc.sg is the lemma': 'den Bahnsteig',
    'walnut de article': 'die Walnuss',
    'spice de article': 'das Gewürz',
    'new-year de article': 'das Neujahr',
    'new-year de acc.sg is the lemma': 'das Neujahr',
    'tin es article': 'la lata',
    't-shirt en pl': 'T-shirts',
  }),
);
