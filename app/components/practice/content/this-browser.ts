import { z } from 'zod';

import type { Device } from './course-arrival';

/** Not every browser says it, and then nobody asked to save data. */
const savingSchema = z.object({ connection: z.object({ saveData: z.boolean() }) });

export const thisBrowser: Device = {
  isOnline: () => navigator.onLine,
  isSavingData: () => savingSchema.safeParse(navigator).data?.connection.saveData ?? false,
  now: Date.now,
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};
