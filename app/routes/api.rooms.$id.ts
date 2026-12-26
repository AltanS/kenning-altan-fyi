import type { Route } from './+types/api.rooms.$id';
import { jsonError } from '#app/lib/api-auth.server';
import { loadRoomView } from '#app/lib/rooms/room-view.server';
import { authMiddleware } from '#app/middleware/auth';
import { getUser } from '#app/middleware/helpers';
import { getOwnedRoom } from '#app/models/rooms.server';
import { getRawDb } from '#drizzle/db';

/**
 * `GET /api/rooms/:id`, where one room stands, as JSON.
 *
 * IT NEVER ENQUEUES, and nothing else a reader can reach does. It stays for a tab
 * of the old app that waits for a room of its own.
 *
 * Another reader's room id answers 404, exactly like an id that does not exist.
 */
export const middleware = [authMiddleware];

export async function loader({ context, params }: Route.LoaderArgs): Promise<Response> {
  const db = getRawDb();
  const room = await getOwnedRoom(db, { userId: getUser(context).id, roomId: params.id });
  if (room === null) throw jsonError(404, 'not found');
  return Response.json(await loadRoomView(db, room));
}
