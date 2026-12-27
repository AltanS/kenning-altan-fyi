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

import { AppFrame } from '#app/components/app-frame';
import AppWrapper from '#app/components/app-wrapper';
import { TutorProvider } from '#app/components/model/tutor-provider';
import { useAccountSync } from '#app/hooks/use-account-sync';
import { useHintConfirmation } from '#app/hooks/use-hint-confirmation';
import { appStore } from '#app/lib/shell/app-store';
import { sayWaitingFarewell } from '#app/lib/shell/farewell';
import { announceFirstText } from '#app/lib/shell/late-part';
import { markAppStarted } from '#app/lib/shell/start-rescue';
import { stayInWorld } from '#app/lib/shell/world-guard';
import { StoreProvider } from '#app/lib/store/use-live';

export const clientMiddleware = [stayInWorld('app')];

export function clientLoader(): null {
  // Opens the store while the frame is drawn. A store that cannot be opened is reported by the first screen that reads it.
  appStore.kv.get('deviceId').catch(() => undefined);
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
  useHintConfirmation();
  useAccountSync();
  useEffect(() => {
    markAppStarted();
    announceFirstText();
    sayWaitingFarewell();
  }, []);
  return (
    <StoreProvider value={appStore}>
      <TutorProvider>
        <AppWrapper>
          <Outlet />
        </AppWrapper>
      </TutorProvider>
    </StoreProvider>
  );
}
