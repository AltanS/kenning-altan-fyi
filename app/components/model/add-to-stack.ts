/**
 * Add a word or expression surfaced by the capable AI desk into the learner's practice stack (`items`).
 * Preserves existing item metadata when the word is already in the stack.
 */
import type { Lexicon } from '#app/lib/dictionary/lexicon';
import type { Lang } from '#app/lib/lang';
import { learnerItemId, type LearnerItem, type Store } from '#app/lib/store/ports';

export interface AddWordToStackInput {
  store: Store;
  lexicon: Lexicon | null;
  lang: Lang;
  glossLang: Lang;
  lemma: string;
  gloss: string;
  context?: string | null;
  contextGloss?: string | null;
  now?: () => number;
}

export interface AddWordToStackResult {
  id: string;
  state: 'added' | 'already';
}

function cleanOptionalText(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * Write or update one `LearnerItem` in the store after an explicit tap on "+ Stack".
 * Returns whether the word was newly added or was already present in the stack.
 */
export async function addWordToStack({
  store,
  lexicon,
  lang,
  glossLang,
  lemma,
  gloss,
  context,
  contextGloss,
  now = Date.now,
}: AddWordToStackInput): Promise<AddWordToStackResult> {
  const cleanLemma = lemma.trim();
  const cleanGloss = gloss.trim();
  const cleanContext = cleanOptionalText(context);
  const cleanContextGloss = cleanOptionalText(contextGloss);
  const id = learnerItemId({ lang, lemma: cleanLemma, glossLang });
  const existing = await store.rows.items.get(id);
  const concept = lexicon?.words(cleanLemma, lang)[0]?.concept ?? lexicon?.forms(cleanLemma, lang)[0]?.concept ?? null;
  const fallbackGlossSource: LearnerItem['glossSource'] = concept !== null ? 'list' : 'own';

  if (existing !== null) {
    const hasGloss = existing.gloss.trim() !== '';
    const hasContext = existing.context !== null && existing.context.trim() !== '';
    const nextContext = hasContext ? existing.context : cleanContext;
    const nextContextGloss =
      hasContext ? existing.contextGloss
      : cleanContext !== null ? cleanContextGloss
      : existing.contextGloss;
    const row: LearnerItem = {
      id,
      lang: existing.lang,
      lemma: existing.lemma,
      glossLang: existing.glossLang,
      gloss: hasGloss ? existing.gloss : cleanGloss,
      glossSource: hasGloss ? existing.glossSource : fallbackGlossSource,
      conceptId: existing.conceptId ?? concept?.id ?? null,
      source: existing.source,
      entryId: existing.entryId,
      context: nextContext,
      contextGloss: nextContextGloss,
      contextForm: existing.contextForm,
      addedAt: existing.addedAt,
      lookups: existing.lookups,
      lastLookupAt: existing.lastLookupAt,
    };
    if (existing.local !== undefined) row.local = existing.local;
    await store.rows.items.put(row);
    return { id, state: 'already' };
  }

  const at = now();
  const row: LearnerItem = {
    id,
    lang,
    lemma: cleanLemma,
    glossLang,
    gloss: cleanGloss,
    glossSource: fallbackGlossSource,
    conceptId: concept?.id ?? null,
    source: 'tutor',
    entryId: null,
    context: cleanContext,
    contextGloss: cleanContextGloss,
    contextForm: null,
    addedAt: at,
    lookups: 1,
    lastLookupAt: at,
  };
  await store.rows.items.put(row);
  return { id, state: 'added' };
}
