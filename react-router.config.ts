import type { Config } from "@react-router/dev/config";

export default {
  // The server writes the account doors, the legal pages and the old screens.
  ssr: true,
  // The app itself is ONE static document. The build renders `/` once, and
  // `server.ts` sends those bytes for every app path (`app/lib/shell/contract.ts`).
  prerender: ["/"],
  // The whole route manifest ships as one hashed file in `assets/`, instead of
  // being discovered route by route through `/__manifest?paths=`. The service
  // worker precaches that file (scripts/build-precache.ts), so a client
  // navigation to a screen the reader never opened still works offline.
  routeDiscovery: { mode: "initial" },
  // One file per route. Split, the document names the parts of `_app.tsx` but
  // not its component, and the first screen waits for one more round trip.
  splitRouteModules: false,
} satisfies Config;
