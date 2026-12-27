/**
 * The wish as far as the learner has typed it. It lives as long as the tab, so it is still there after the
 * sign-in at a provider, after a look at Settings and after a reload.
 */
import { z } from 'zod';

import { EXPLAIN_LANGS, LANGS } from '#app/lib/lang';
import { LEVELS } from './format';

const STORED = 'kenning.wish';

const draftSchema = z.object({
  request: z.string(),
  /** null: what the learner learns. */
  lang: z.enum(LANGS).nullable(),
  explainIn: z.enum(EXPLAIN_LANGS).nullable(),
  level: z.enum(LEVELS).nullable(),
  /** null: nobody asked for a length, so it is a whole course. */
  size: z.enum(['course', 'lesson']).nullable().default(null),
  /** The learner is on the way without an account: copy the prompt, paste the answer. */
  isPasting: z.boolean(),
});

export type WishDraft = z.infer<typeof draftSchema>;

export const EMPTY_DRAFT: WishDraft = { request: '', lang: null, explainIn: null, level: null, size: null, isPasting: false };

let draft: WishDraft | null = null;
const listeners = new Set<() => void>();

function stored(): WishDraft {
  try {
    const read = draftSchema.safeParse(JSON.parse(globalThis.sessionStorage?.getItem(STORED) ?? 'null'));
    return read.success ? read.data : EMPTY_DRAFT;
  } catch {
    return EMPTY_DRAFT;
  }
}

function store(next: WishDraft): void {
  try {
    globalThis.sessionStorage?.setItem(STORED, JSON.stringify(next));
  } catch {
    // Blocked or full. The draft then lives as long as the page.
  }
}

export const wishDraft = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  read(): WishDraft {
    draft ??= stored();
    return draft;
  },
  change(patch: Partial<WishDraft>): void {
    draft = { ...wishDraft.read(), ...patch };
    store(draft);
    for (const listener of listeners) listener();
  },
  clear(): void {
    wishDraft.change(EMPTY_DRAFT);
  },
};
