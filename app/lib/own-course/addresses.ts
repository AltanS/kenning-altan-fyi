/**
 * Where the pages of own courses are. What the learner typed or looked up goes into the fragment only, which a
 * browser never sends to a server.
 */
import { z } from 'zod';

import { EXPLAIN_LANGS, LANGS } from '#app/lib/lang';
import { LEVELS } from './format';

export const MAKE_PATH = '/practice/own/new';
/** Where a learner connects a model and chooses which one does what. */
export const MODELS_PATH = '/settings#model';

export function madeCoursePath(courseId: string): string {
  return `/practice/own/${courseId}`;
}

/** What the reader brings along. null: it says nothing about that. */
const intentSchema = z.object({
  wish: z.string().nullable(),
  lang: z.enum(LANGS).nullable().catch(null),
  explainIn: z.enum(EXPLAIN_LANGS).nullable().catch(null),
  level: z.enum(LEVELS).nullable().catch(null),
  size: z.enum(['course', 'lesson']).nullable().catch(null),
});
export type NewIntent = z.infer<typeof intentSchema>;

/**
 * The address for "I want a new course". A looked-up word brings a wish and its language. The tutor brings all of
 * `Tutor.courseWish` under the same names (`request` as `wish`), and `size: 'lesson'` for one part.
 */
export function newCourseAddress(intent: Partial<NewIntent> = {}): string {
  const params = new URLSearchParams({ new: '1' });
  for (const [name, value] of Object.entries(intent)) {
    if (value !== null && value !== undefined) params.set(name, value);
  }
  return `${MAKE_PATH}#${params.toString()}`;
}

/** null when the reader did not ask for a new course. */
export function readNewIntent(hash: string): NewIntent | null {
  const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
  if (!params.has('new')) return null;
  const read = (name: keyof NewIntent): string | null => params.get(name);
  return intentSchema.parse({ wish: read('wish'), lang: read('lang'), explainIn: read('explainIn'), level: read('level'), size: read('size') });
}
