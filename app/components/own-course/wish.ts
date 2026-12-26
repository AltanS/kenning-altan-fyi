/** The wish as the maker takes it, from what is typed and what the learner learns. */
import type { LearnerSetup } from '#app/components/practice/learner/learner-setup';
import { EXPLAIN_LANGS, type ExplainLang, type Lang } from '#app/lib/lang';
import type { CourseWish } from '#app/lib/own-course/prompts';
import type { WishDraft } from '#app/lib/own-course/wish-draft';

export const WISH_MAX = 300;

/** A course cannot be explained in the language it teaches. */
export function explainLangFor(lang: Lang, wanted: ExplainLang): ExplainLang {
  if (wanted !== lang) return wanted;
  return EXPLAIN_LANGS.find((other) => other !== lang) ?? wanted;
}

export function wishFrom(draft: WishDraft, setup: Pick<LearnerSetup, 'lang' | 'explainIn'>): CourseWish {
  const lang = draft.lang ?? setup.lang ?? 'tr';
  return { request: draft.request.trim(), lang, explainIn: explainLangFor(lang, draft.explainIn ?? setup.explainIn), level: draft.level };
}

export type WishFault = 'empty' | 'long';

export function faultOf({ request }: Pick<CourseWish, 'request'>): WishFault | null {
  if (request === '') return 'empty';
  return request.length > WISH_MAX ? 'long' : null;
}
