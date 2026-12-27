/**
 * The one talk that is under way on this device, so that a reload does not lose it. hidden-kv.ts says who can never
 * see it. In a database that is left over nothing is kept, so there a talk lives only as long as its tab.
 */
import { z } from 'zod';

import type { TalkDrafts, TutorDraft } from '#app/lib/ai/tutor/contracts';
import { LANGS } from '#app/lib/lang';
import { hiddenKv } from './hidden-kv';
import { HIDDEN_KV } from './maker-keys';

/** After a day nobody remembers where a talk was. It then begins again, and not in the middle. */
const KEPT_MS = 24 * 60 * 60 * 1000;

const lang = z.enum(LANGS);
const draftSchema: z.ZodType<TutorDraft> = z.object({
  anchor: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('scene'), lang, sceneId: z.string() }),
    z.object({ kind: z.literal('free'), lang, topic: z.string().nullable() }),
  ]),
  startedAt: z.number(),
  lines: z.array(z.object({ who: z.enum(['partner', 'learner']), text: z.string() })).min(1),
});

export function talkDrafts(database: string, now: () => number = Date.now): TalkDrafts {
  const { read, write } = hiddenKv(database);
  // Each call opens the database for itself. One after the other, or a line that is still on its way could come
  // back after the talk is over.
  let last: Promise<unknown> = Promise.resolve();
  const inTurn = <Result>(work: () => Promise<Result>): Promise<Result> => {
    const next = last.then(work, work);
    last = next;
    return next;
  };
  return {
    read: () =>
      inTurn(async () => {
        const text = await read(HIDDEN_KV.tutorDraft);
        const draft = text === null ? null : readDraft(text);
        if (draft !== null && now() - draft.startedAt < KEPT_MS) return draft;
        if (text !== null) await write(HIDDEN_KV.tutorDraft, null);
        return null;
      }),
    write: (draft) => inTurn(() => write(HIDDEN_KV.tutorDraft, JSON.stringify(draft))),
    clear: () => inTurn(() => write(HIDDEN_KV.tutorDraft, null)),
  };
}

/** The cause is not passed on: the message of `JSON.parse` quotes the text, and the learner's lines are in it. */
function readDraft(text: string): TutorDraft | null {
  try {
    return draftSchema.safeParse(JSON.parse(text)).data ?? null;
  } catch {
    return null;
  }
}
