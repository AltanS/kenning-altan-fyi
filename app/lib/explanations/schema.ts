/**
 * An explanation of the old app: a model on the server answered a question about words in parts, and the reader
 * keeps the answer in the notebook. Nothing makes new ones.
 *
 * EVERY ANSWER THAT EXISTS PASSED THIS SCHEMA when it was written. So the limits and the two rules at the end
 * refuse no answer that somebody has. They hold for a file that somebody imports, where the screen would
 * otherwise draw a table whose rows do not fit its header.
 */
import { z } from 'zod';

/** A closed list, because the screen translates it: `explain.register.<key>` in the locale catalogs. */
export const EXPLAIN_REGISTERS = [
  'neutral',
  'formal',
  'informal',
  'slang',
  'technical',
  'literary',
  'dated',
  'regional',
] as const;

/** `text` is in the language of the words, `translation` in the language of the reader. */
const example = z.object({
  text: z.string().min(1).max(200),
  translation: z.string().min(1).max(200),
});

const term = z.object({
  term: z.string().min(1).max(60),
  meaning: z.string().min(1).max(200),
  /** Absent for an ordinary word. */
  register: z.enum(EXPLAIN_REGISTERS).optional(),
  examples: z.array(example).min(1).max(2),
});

/** Where to read more: the work, and the place in it. A model often did not know the address. */
const reference = z.object({
  title: z.string().min(1).max(80),
  locator: z.string().min(1).max(120),
  url: z.string().url().max(300).optional(),
});

/** One row of the table that compares the terms, with one cell per term in the order of `terms`. */
const contrast = z.object({
  aspect: z.string().min(1).max(40),
  byTerm: z.array(z.string().min(1).max(120)),
});

export const explanationSchema = z
  .object({
    answer: z.string().min(1).max(500),
    terms: z.array(term).max(3),
    contrasts: z.array(contrast).max(4),
    pitfalls: z.array(z.string().min(1).max(160)).max(3),
    /** Other words worth looking up, in the language of the question. */
    related: z.array(z.string().min(1).max(60)).max(4),
    /** The first answers were written without this field. Without the default they could not be read. */
    references: z.array(reference).max(3).default([]),
  })
  .superRefine((value, ctx) => {
    if (value.terms.length < 2 && value.contrasts.length > 0) {
      ctx.addIssue({ code: 'custom', path: ['contrasts'], message: 'contrasts need two or more terms' });
      return;
    }
    for (const [index, row] of value.contrasts.entries()) {
      if (row.byTerm.length === value.terms.length) continue;
      ctx.addIssue({
        code: 'custom',
        path: ['contrasts', index, 'byTerm'],
        message: `expected one cell per term (${value.terms.length}), got ${row.byTerm.length}`,
      });
    }
  });

export type Explanation = z.infer<typeof explanationSchema>;
export type ExplanationTerm = Explanation['terms'][number];
