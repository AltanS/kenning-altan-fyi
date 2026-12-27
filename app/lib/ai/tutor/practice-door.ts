/**
 * The one way from a text of a model into practice: a line that the learner tapped becomes the sentence of one
 * word. The word is then asked as an open gap, so a wrong suggestion can never turn a right answer into a miss.
 * It writes no review event and no card.
 */
import { readExplainLang } from '#app/lib/ai/tutor/content';
import type { PracticeDoor } from '#app/lib/ai/tutor/contracts';
import type { Lexicon } from '#app/lib/dictionary/lexicon';
import type { Lang } from '#app/lib/lang';
import { learnerItemId, type LanguageProfile, type LearnerItem, type Store, type Stored } from '#app/lib/store/ports';
import { gapFromContext } from '#app/lib/tutor/own-words/context-gap';
import { isPractisable } from '#app/lib/tutor/own-words/recall-items';

export interface PracticeDoorDeps {
  store: Pick<Store, 'rows'>;
  lexicon: () => Promise<Lexicon | null>;
  /** The translation engine of the app. The meaning of a line never comes from the model that wrote it. */
  translate: (input: { text: string; from: Lang; to: Lang }) => Promise<string>;
  now: () => number;
}

const ONE_WORD = /^[\p{L}\p{M}]+(?:['’-][\p{L}\p{M}]+)*$/u;

export function createPracticeDoor({ store, lexicon, translate, now }: PracticeDoorDeps): PracticeDoor {
  async function glossLangFor(lang: Lang): Promise<Lang> {
    const profile = (await store.rows.profile.list()).find((row): row is Stored<LanguageProfile> => row.kind === 'language' && row.id === lang);
    return profile?.glossLang ?? (await readExplainLang(store));
  }

  /** The word of the list when the form is one of its forms, else the form itself with the meaning of the engine. */
  async function wordOf({ form, lang, glossLang }: { form: string; lang: Lang; glossLang: Lang }) {
    const list = await lexicon();
    const concept = list?.words(form, lang)[0]?.concept ?? list?.forms(form, lang)[0]?.concept ?? null;
    if (concept !== null) {
      return { lemma: concept.words[lang].lemma, conceptId: concept.id, gloss: concept.words[glossLang].lemma, glossSource: 'list' as const };
    }
    return { lemma: form, conceptId: null, gloss: await translate({ text: form, from: lang, to: glossLang }), glossSource: 'guess' as const };
  }

  return async ({ suggestion, lang, consent }) => {
    if (consent.suggestionId !== suggestion.id || !(consent.tappedAt > 0)) throw new Error('Practice needs the tap on this suggestion.');
    const [only] = suggestion.changed;
    if (only === undefined || suggestion.changed.length !== 1 || !ONE_WORD.test(only.to)) return { state: 'no-gap' };
    const glossLang = await glossLangFor(lang);
    const word = await wordOf({ form: only.to, lang, glossLang });
    if (!isPractisable(word.lemma)) return { state: 'no-gap' };
    const id = learnerItemId({ lang, lemma: word.lemma, glossLang });
    const known = await store.rows.items.get(id);
    const at = now();
    const row: LearnerItem = {
      id,
      lang,
      glossLang,
      // A meaning that stands there was picked or written before, and stays.
      ...(known === null ? word : { lemma: known.lemma, conceptId: known.conceptId, gloss: known.gloss, glossSource: known.glossSource }),
      source: 'tutor',
      // The entry belongs to the sentence that stood here before.
      entryId: null,
      context: suggestion.better,
      contextGloss: null,
      contextForm: only.to,
      addedAt: known?.addedAt ?? at,
      lookups: known?.lookups ?? 1,
      lastLookupAt: at,
    };
    if (known?.local !== undefined) row.local = known.local;
    if (gapFromContext(row) === null) return { state: 'no-gap' };
    row.contextGloss = await translate({ text: suggestion.better, from: lang, to: glossLang });
    await store.rows.items.put(row);
    return { state: known === null ? 'added' : 'updated', itemId: id };
  };
}
