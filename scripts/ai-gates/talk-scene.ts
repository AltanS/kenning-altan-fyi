/** Apart from items.ts, because the page imports it and may not pull in node:fs. */
import { z } from 'zod';

import { sceneSchema } from '../../content/schema';

/**
 * Only what the partner of a scene needs, the whole scene schema asks for written turns too. A card without matters
 * has no talk, so they are required here.
 */
export const talkSceneSchema = sceneSchema
  .pick({ id: true, lang: true, talk: true })
  .required({ talk: true })
  .extend({ address: z.enum(['du', 'Sie', 'tú', 'usted', 'sen', 'siz', 'you']) })
  .refine((scene) => scene.talk.matters !== undefined, 'a talk needs matters');
