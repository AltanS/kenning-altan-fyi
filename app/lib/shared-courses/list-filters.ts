/** The filters of the public list, in the address. `all` is a choice, a missing one means "as the learner is". */
import { EXPLAIN_LANGS, LANGS, type ExplainLang, type Lang } from '#app/lib/lang';
import { LEVELS } from '#app/lib/own-course/format';
import type { CourseQuery } from './contract';

export const ALL = 'all';

export interface LearnerDefaults {
  lang: Lang | null;
  explainIn: ExplainLang;
}

export function readFilters(params: URLSearchParams, defaults: LearnerDefaults): CourseQuery {
  const pick = <Value extends string>(name: string, known: readonly Value[], otherwise: Value | undefined): Value | undefined => {
    const asked = params.get(name);
    if (asked === ALL) return undefined;
    return known.find((value) => value === asked) ?? otherwise;
  };
  const page = Number(params.get('page') ?? 1);
  return {
    lang: pick('lang', LANGS, defaults.lang ?? undefined),
    level: pick('level', LEVELS, undefined),
    explainIn: pick('explainIn', EXPLAIN_LANGS, defaults.explainIn),
    page: Number.isInteger(page) && page >= 1 && page <= 1000 ? page : 1,
  };
}

/** The address after one filter was changed. Another filter starts at the first page again. */
export function withFilter(params: URLSearchParams, { name, value }: { name: 'lang' | 'level' | 'explainIn' | 'page'; value: string }): URLSearchParams {
  const next = new URLSearchParams(params);
  if (name !== 'page') next.delete('page');
  next.set(name, value);
  return next;
}
