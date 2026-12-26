/** The two choices Practice writes into the profile: the language, and the start of the course. */
import type { ExplainLang, Lang } from '#app/lib/lang';
import type { LanguageProfile, PersonProfile, Store } from '#app/lib/store/ports';
import { glossLangOf } from '#app/lib/tutor/own-words/gloss-lang';
import { defaultGlossLang } from './learner-setup';

type ProfileStore = Pick<Store, 'rows'>;

async function personOf(store: ProfileStore, explainIn: ExplainLang): Promise<PersonProfile> {
  const row = await store.rows.profile.get('me');
  if (row?.kind === 'person') return row;
  return { id: 'me', kind: 'person', activeLang: null, explainIn, lookupsIn: true };
}

async function languageOf(store: ProfileStore, lang: Lang, explainIn: ExplainLang): Promise<LanguageProfile> {
  const row = await store.rows.profile.get(lang);
  if (row?.kind === 'language') return row;
  // The first setting must not turn the meanings around: it keeps the language they are read in now.
  const used = glossLangOf({ lang, profile: null, rows: await store.rows.items.list() });
  return {
    id: lang,
    kind: 'language',
    glossLang: used ?? defaultGlossLang({ lang, explainIn }),
    size: 'normal',
    source: 'own',
    startUnit: null,
  };
}

export async function chooseLanguage(
  store: ProfileStore,
  { lang, explainIn }: { lang: Lang; explainIn: ExplainLang },
): Promise<void> {
  await store.rows.profile.put({ ...(await personOf(store, explainIn)), activeLang: lang });
}

/**
 * The learner starts the course with this unit. From now on units and topic words may enter the plan.
 * A learner who is in the course already keeps their place: practising another unit does not move them.
 */
export async function startCourse(
  store: ProfileStore,
  { lang, unitId, explainIn }: { lang: Lang; unitId: string; explainIn: ExplainLang },
): Promise<void> {
  const profile = await languageOf(store, lang, explainIn);
  if (profile.source === 'course') return;
  await store.rows.profile.put({ ...profile, source: 'course', startUnit: unitId });
}
