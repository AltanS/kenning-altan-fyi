/** What run.ts asks the page and what comes back. Both ends parse it, it crosses the DevTools socket. */
import { z } from 'zod';

import { LANGS } from '#app/lib/lang';
import { talkSceneSchema } from '../talk-scene';

const lang = z.enum(LANGS);
const text = z.string();

export const requestSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('capability') }),
  /** Downloads the model and its engine into the profile, when they are not there, and loads the model. */
  z.strictObject({ kind: z.literal('prepare') }),
  z.strictObject({ kind: z.literal('load') }),
  z.strictObject({
    kind: z.literal('sentence'),
    sentence: text,
    lang,
    translation: text,
    translationLang: lang,
  }),
  z.strictObject({ kind: z.literal('examples'), lang, phrase: text, meaning: text, pattern: text, own: text }),
  z.strictObject({
    kind: z.literal('translate'),
    text,
    from: lang,
    to: lang,
    /** The lines of the word list. The page has no list, so they come with the question. */
    facts: z.strictObject({
      words: z.array(text).readonly(),
      inExamples: z.array(z.array(text).readonly()).readonly(),
    }),
  }),
  z.strictObject({ kind: z.literal('talk-open'), scene: talkSceneSchema }),
  z.strictObject({ kind: z.literal('talk-say'), text }),
]);

export type PageRequest = z.input<typeof requestSchema>;

export const rawSchema = z.strictObject({
  text,
  finish: text,
  ms: z.number(),
  tokens: z.number(),
  /** Time to the first word and words per second, where the runtime measures them. */
  ttftMs: z.number().optional(),
  tps: z.number().optional(),
});
export type Raw = z.infer<typeof rawSchema>;

export const replySchema = z.strictObject({
  state: z.enum(['ok', 'refused', 'stopped', 'other-tab', 'absent']),
  shown: text.nullable(),
  failure: text.nullable(),
  raw: z.array(rawSchema),
  ms: z.number(),
  modelId: text.optional(),
  tier: z.enum(['a', 'b', 'c', 'd']).optional(),
  turn: z
    .strictObject({
      line: text.nullable(),
      aside: z.enum(['language-question', 'off-scene']).nullable(),
      ended: z.boolean(),
    })
    .optional(),
});

export type PageReply = z.infer<typeof replySchema>;
