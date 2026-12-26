/**
 * The layout of every app screen: sidebar at md and up, drawer plus tab bar
 * below it.
 *
 * EVERYTHING UNDER IT RUNS IN THE BROWSER. The build renders this one route once,
 * for `/`, and Express sends those bytes for every app path. So no route under it
 * may export a `loader` or an `action`: there is no server behind them that
 * could answer. `tests/unit/shell/app-routes.test.ts` holds that rule.
 *
 * THE CLIENT LOADER IS WHAT MAKES THE FILE NEUTRAL. A route with a client loader
 * and a fallback is drawn as its fallback in the prerendered file, and nothing
 * below it is drawn at all. So the file names no screen, no language and no
 * reader, and the browser hydrates it on any address.
 *
 * It never runs again: it has nothing that could change.
 */
import { useEffect } from 'react';
import { Outlet } from 'react-router';

import AppWrapper, { AppFrame } from '#app/components/app-wrapper';
import { useAccountSync } from '#app/hooks/use-account-sync';
import { useMe } from '#app/hooks/use-me';
import { confirmSignedInHint } from '#app/lib/auth/signed-in-hint';
import { appStore } from '#app/lib/shell/app-store';
import { stayInWorld } from '#app/lib/shell/world-guard';
import { StoreProvider } from '#app/lib/store/use-live';

export const clientMiddleware = [stayInWorld('app')];

export function clientLoader(): null {
  return null;
}

export function shouldRevalidate(): boolean {
  return false;
}

/** What the static file shows until the screen is there. The same for every address. */
export function HydrateFallback() {
  return <AppFrame />;
}

/**
 * Checks the signed-in hint against the account that the server names.
 *
 * IT IS THE ONLY PLACE WHERE A SERVER ANSWER WRITES THE HINT. It adopts the first
 * account, clears a pause when the SAME account signs in again, and pauses sync
 * when a DIFFERENT account signs in on a device holding someone else's data. An
 * unknown answer is skipped, because a hint cannot confirm itself.
 *
 * `_doc.screens.tsx` uses it too, so signing in on the way to a server page counts.
 */
export function useHintConfirmation(): void {
  const me = useMe();
  const userId = me.status === 'known' ? (me.user?.id ?? null) : null;
  useEffect(() => {
    if (userId !== null) confirmSignedInHint(userId);
  }, [userId]);
}

export default function AppLayout() {
  useHintConfirmation();
  useAccountSync();
  return (
    <StoreProvider value={appStore}>
      <AppWrapper>
        <Outlet />
      </AppWrapper>
    </StoreProvider>
  );
}
