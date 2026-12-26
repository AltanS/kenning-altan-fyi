/**
 * `GET /api/me`: who is signed in, which build this server runs, and whether
 * sign-up is open.
 *
 * The app is one static document, so it cannot know any of it when it starts. It
 * paints first and asks afterwards. `user: null` means "nobody", said by the
 * server. A failed request means "unknown", and the client must never read it
 * as signed out. `goneUserId` says that the account of this session was deleted.
 *
 * It gates nothing. Every route that needs an account asks the cookie itself.
 * The session cookie slides here like on every request, through the middleware
 * that `app/root.tsx` exports.
 */
import type { LoaderFunctionArgs } from 'react-router';

import { CONFIG } from '#app/config';
import { SERVER_BUILD } from '#app/lib/build-info.server';
import type { MeAnswer } from '#app/lib/shell/contract';
import { readGoneUserId, readUserForDisplay } from '#app/middleware/auth';
import { getUserProfile } from '#app/models/user-profiles.server';
import { getRawDb } from '#drizzle/db';

export async function loader({ request }: LoaderFunctionArgs): Promise<Response> {
  const user = await readMe(request);
  const goneUserId = user === null ? await readGoneUserId(request) : null;
  const answer: MeAnswer = {
    user,
    ...(goneUserId !== null && { goneUserId }),
    build: SERVER_BUILD.sha,
    signUp: CONFIG.signUp.mode,
  };
  return Response.json(answer, { headers: { 'Cache-Control': 'no-store' } });
}

async function readMe(request: Request): Promise<MeAnswer['user']> {
  const user = await readUserForDisplay(request);
  if (user === null) return null;
  const profile = await getUserProfile(getRawDb(), user.id);
  return { id: user.id, email: user.email, name: profile.publicName, isAdmin: user.isSuperadmin };
}
