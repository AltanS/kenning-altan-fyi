/** How the address of the list keeps to the language that is learned now, which the learner changes in the sidebar. */
import type { Lang } from '#app/lib/lang';
import { withFilter } from '#app/lib/shared-courses/list-filters';
import type { FilterName } from './list-filters-bar';

export interface FilterChoice {
  name: FilterName | 'page';
  value: string;
}

/** The language that is learned needs no place in the address. Without one the list follows the sidebar. */
export function addressAfter(params: URLSearchParams, choice: FilterChoice, learning: Lang | null): URLSearchParams {
  const next = withFilter(params, choice);
  if (choice.name === 'lang' && choice.value === learning) next.delete('lang');
  return next;
}

/** Page 3 of the Turkish courses is no page of the Spanish ones, so another language starts at the first page. */
export function addressAfterSwitch(params: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(params);
  if (!next.has('lang')) next.delete('page');
  return next;
}
