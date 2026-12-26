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
import { Outlet } from 'react-router';

import AppWrapper, { AppFrame } from '#app/components/app-wrapper';
import { useAccountSync } from '#app/hooks/use-account-sync';
import { stayInWorld } from '#app/lib/shell/world-guard';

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

export default function AppLayout() {
  useAccountSync();
  return (
    <AppWrapper>
      <Outlet />
    </AppWrapper>
  );
}
