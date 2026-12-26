import { Outlet } from 'react-router';
import { NeedsConnectionBoundary } from '#app/components/needs-connection-boundary';
import { authMiddleware } from '#app/middleware/auth';

/**
 * TRANSITION. The old screens whose rows live on the server, under an account.
 *
 * A pathless layout that carries `authMiddleware`, so a route file in this block
 * is gated because of where it sits, not because a list somewhere says so. A
 * route that loses its server loader leaves the block and moves under `_app`,
 * where no screen needs an account. The file goes with the last of them.
 *
 * IT RENDERS NOTHING OF ITS OWN. The chrome is already around it, one level up
 * (`_doc.screens.tsx`), so a second one here would be a frame inside a frame.
 *
 * IT TOUCHES NO LOCAL DATA. The gate blocks the SCREEN, never the device's own
 * store: a visitor's lists and history are theirs, they were never uploaded,
 * and a redirect must not be the thing that deletes them.
 */
export const middleware = [authMiddleware];

export default function GatedScreensLayout() {
  return <Outlet />;
}

/**
 * The calm screen for a gated route whose server cannot be reached.
 *
 * Every screen under this layout loads its data from the app server, and the
 * ones with no client loader of their own (lists, history, favourites, settings,
 * quiz) have nothing to show without it. Offline, their request fails, and the
 * default boundary above this one replaces the whole app, shell included, with a
 * crash page. `NeedsConnectionBoundary` keeps the shell and draws one plain card
 * inside it, and hands every other error to the parent boundary. `/account`
 * sits outside this layout and wears the same boundary for the same reason.
 */
export function ErrorBoundary() {
  return <NeedsConnectionBoundary />;
}
