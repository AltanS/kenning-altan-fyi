/** The shape of results.json. Apart from the file that reads it, because the scripts that write it need it too. */
import { z } from 'zod';

import { PROVIDER_IDS } from '#app/lib/ai/model/port';
import { TUTOR_MOVES, type TestResult } from '#app/lib/ai/tutor/ask-table';
import { LANGS } from '#app/lib/lang';

const count = z.number().int().nonnegative();
const hash = z.string().regex(/^[0-9a-f]{64}$/u);

export const resultsSchema: z.ZodType<TestResult[]> = z.array(
  z
    .strictObject({
      family: z.string().min(1),
      modelId: z.string().min(1),
      via: z.enum([...PROVIDER_IDS, 'bench']),
      move: z.enum(TUTOR_MOVES),
      lang: z.enum(LANGS),
      source: z.enum(LANGS).nullable(),
      samples: count.positive(),
      wrong: count,
      misfit: count,
      askHash: hash,
      itemsHash: hash,
      judges: z.array(z.string().min(1)).min(1),
      readBy: z.string(),
      readAt: z.string(),
    })
    .refine(({ samples, wrong, misfit }) => wrong + misfit <= samples, 'more faults than samples'),
);
