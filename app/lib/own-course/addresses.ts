/**
 * Where the pages of own courses are. What the learner typed or looked up goes into the fragment only, which a
 * browser never sends to a server.
 */
import { isLang, type Lang } from '#app/lib/lang';
import type { MakerSize } from './run';

export const MAKE_PATH = '/practice/own/new';
/** Where a learner connects a model and chooses which one does what. */
export const MODELS_PATH = '/settings#model';

export function madeCoursePath(courseId: string): string {
  return `/practice/own/${courseId}`;
}

/** The address for "I want a new course", with the wish that a looked-up word or sentence brings along. */
export function newCourseAddress({ wish, lang, size }: { wish?: string; lang?: Lang; size?: MakerSize } = {}): string {
  const params = new URLSearchParams({ new: '1' });
  if (wish !== undefined) params.set('wish', wish);
  if (lang !== undefined) params.set('lang', lang);
  if (size !== undefined) params.set('size', size);
  return `${MAKE_PATH}#${params.toString()}`;
}

export interface NewIntent {
  wish: string | null;
  lang: Lang | null;
  size: MakerSize | null;
}

/** null when the reader did not ask for a new course. */
export function readNewIntent(hash: string): NewIntent | null {
  const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
  if (!params.has('new')) return null;
  const lang = params.get('lang');
  const size = params.get('size');
  return {
    wish: params.get('wish'),
    lang: lang !== null && isLang(lang) ? lang : null,
    size: size === 'lesson' || size === 'course' ? size : null,
  };
}
