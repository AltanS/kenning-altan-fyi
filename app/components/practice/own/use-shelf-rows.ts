import { useCallback } from 'react';

import type { ExplainLang, Lang } from '#app/lib/lang';
import { createShelf, type NewerCourse } from '#app/lib/own-course/shelf';
import type { Store } from '#app/lib/store/ports';
import { useLive, useStore } from '#app/lib/store/use-live';
import { currentUnit } from '../course/unit-states';
import { readOriginal, readPartRows } from './use-own-course';

/** One own course in the list of Practice. */
export interface ShelfRow {
  id: string;
  title: string;
  lang: Lang;
  explainIn: ExplainLang;
  /** The course that it is a copy of is here too. */
  isCopy: boolean;
  /** The part where the learner is, from 1. */
  n: number;
  total: number;
}

/** Of every language, and those of `lang` first. Among them the newest course first. */
export async function readShelfRows(store: Store, lang: Lang | null): Promise<ShelfRow[]> {
  const shelf = createShelf({ store });
  const { courses } = await shelf.list();
  const here = await Promise.all(courses.map(({ id }) => shelf.get(id)));
  const rows = await Promise.all(
    here
      .filter((own) => own !== null)
      .map(async (own): Promise<ShelfRow> => {
        const { id, title, lang: learned, explainIn, parts } = own.course;
        const current = currentUnit(await readPartRows(store, own));
        const isCopy = (await readOriginal(store, own)) !== null;
        return { id, title, lang: learned, explainIn, isCopy, n: current?.n ?? parts.length, total: parts.length };
      }),
  );
  return [...rows.filter((row) => row.lang === lang), ...rows.filter((row) => row.lang !== lang)];
}

export interface ShelfRows {
  rows: ShelfRow[];
  /** They need a newer version of the app. */
  newerApp: NewerCourse[];
}

const NONE: ShelfRows = { rows: [], newerApp: [] };

export function useShelfRows(lang: Lang | null): ShelfRows {
  const store = useStore();
  const read = useCallback(async (): Promise<ShelfRows> => {
    const { newerApp } = await createShelf({ store }).list();
    return { rows: await readShelfRows(store, lang), newerApp };
  }, [store, lang]);
  return useLive(read, NONE);
}
