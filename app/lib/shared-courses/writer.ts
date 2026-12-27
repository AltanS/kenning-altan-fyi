/** Who wrote a course, as its file names them. It is a claim of the file, and never an address. */
import { z } from 'zod';

import { PROVIDER_IDS, type ProviderId } from '#app/lib/ai/model/port';

export interface CourseWriter {
  /** Where the model ran. null: more than one place, a pasted answer, or a place that this version of the app does not know. */
  via: ProviderId | null;
  model: string;
}

/** A server can be newer than the app that reads its list, so a new provider costs the name of the place and not the list. */
const named = z.object({ via: z.enum(PROVIDER_IDS).nullable().catch(null), model: z.string() });

export const writerSchema: z.ZodType<CourseWriter, unknown> = z.union([
  named,
  // The first courses were all written at OpenRouter and name the model alone. It goes when MAKER's format is merged.
  z.string().transform((model): CourseWriter => ({ via: 'openrouter', model })),
]);

/** The model of the device, or the one that the browser brings: nobody else has read the wish. */
export function isOnDevice({ via }: CourseWriter): boolean {
  return via === 'device' || via === 'browser';
}

export function isSameWriter(one: CourseWriter, other: CourseWriter): boolean {
  return one.via === other.via && one.model === other.model;
}
