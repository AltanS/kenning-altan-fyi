/**
 * The address of /saved with a filter chosen: /saved#list=<id> or /saved#starred. A fragment, so a bookmark
 * keeps the list and no server sees it. An old /lists/:id link lands on listAddress(id).
 */
import type { ListFilter } from './saved-model';

export function filterFragment(filter: ListFilter): string {
  if (filter.kind === 'list') return `#${new URLSearchParams({ list: filter.listId }).toString()}`;
  return filter.kind === 'starred' ? '#starred' : '';
}

export function readFilterFragment(hash: string): ListFilter {
  if (hash === '#starred') return { kind: 'starred' };
  const listId = new URLSearchParams(hash.replace(/^#/, '')).get('list');
  return listId ? { kind: 'list', listId } : { kind: 'all' };
}

export function listAddress(listId: string): string {
  return `/saved${filterFragment({ kind: 'list', listId })}`;
}
