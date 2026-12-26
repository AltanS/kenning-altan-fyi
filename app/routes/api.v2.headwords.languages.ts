/**
 * `POST /api/v2/headwords/languages`: which language each headword is in.
 *
 * Old list entries hold a headword id and no language. The device asks once per
 * list, with the ids, because the server cannot know the ids of rows that exist
 * only on the device. An id the dictionary does not have is left out.
 */
import { inArray } from 'drizzle-orm';
import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';
import { z } from 'zod';

import { isLang, type Lang } from '#app/lib/lang';
import type { HeadwordLanguagesAnswer, HeadwordLanguagesRequest } from '#app/lib/sync/wire';
import { readJsonBody } from '#app/middleware/sync/read-json';
import { serveSync, syncJson } from '#app/middleware/sync/serve';
import { getRawDb } from '#drizzle/db';
import { headwords } from '#drizzle/schema';

const MAX_IDS = 1000;
/** A thousand ids with quotes and commas take about 40 kB. */
const MAX_BYTES = 65_536;

const requestSchema = z.object({
  ids: z.array(z.string()).max(MAX_IDS),
}) satisfies z.ZodType<HeadwordLanguagesRequest>;

/** Postgres refuses the whole query over one id that is not a UUID. */
const uuidSchema = z.guid();

/** Here only so that a GET gets the JSON refusal, with the sync header, instead of a page. */
export function loader({ request }: LoaderFunctionArgs): Promise<Response> {
  return serveLanguages(request);
}

export function action({ request }: ActionFunctionArgs): Promise<Response> {
  return serveLanguages(request);
}

function serveLanguages(request: Request): Promise<Response> {
  return serveSync({ request, method: 'POST', answer: () => answerLanguages(request) });
}

async function answerLanguages(request: Request): Promise<Response> {
  const body = await readJsonBody({ request, maxBytes: MAX_BYTES });
  if (body.state === 'too-large') return syncJson({ error: 'body-too-large' }, { status: 413 });
  if (body.state === 'not-json') return syncJson({ error: 'invalid-body' }, { status: 400 });

  const parsed = requestSchema.safeParse(body.json);
  if (!parsed.success) return syncJson({ error: 'invalid-body' }, { status: 400 });

  const ids = parsed.data.ids.filter((id) => uuidSchema.safeParse(id).success);
  return syncJson({ languages: await readLanguages(ids) } satisfies HeadwordLanguagesAnswer);
}

async function readLanguages(ids: string[]): Promise<Record<string, Lang>> {
  if (ids.length === 0) return {};
  const found = await getRawDb()
    .select({ id: headwords.id, language: headwords.languageCode })
    .from(headwords)
    .where(inArray(headwords.id, ids));

  const languages: Record<string, Lang> = {};
  for (const { id, language } of found) {
    if (isLang(language)) languages[id] = language;
  }
  return languages;
}
