/**
 * Every file under `app/routes/`, and how it decides whether a caller may see it (ADR-0011).
 *
 * WHY A LIST, WHEN THE ROUTING TREE SAYS MOST OF IT. Because it does not say all of it. A file can carry its own
 * check, a `/api/v1/*` route answers to a key and not to a session, and an `ended` route answers nobody. To
 * find out what a stranger can reach, somebody would have to open every file.
 *
 * And a new route file that nobody classified fails `tests/unit/route-classification-completeness.test.ts`. That
 * test cannot know whether a class is right. It makes somebody think about it before the file ships.
 *
 * IT IS NOT A GATE. Nothing decides access by this map. The gates stand where the decision is made, and this
 * says where to find them.
 *
 * Keys are paths relative to `app/routes/`, with forward slashes.
 */

/**
 * How a file under `app/routes/` decides who may reach it.
 *
 * The categories are about the MECHANISM, not about the answer, because the
 * mechanism is the thing a reader has to go and find. Two routes can both be
 * "signed in only" and be enforced in places that look nothing alike.
 */
export type RouteAccess =
  /** Reachable by anyone, signed in or not, with no account check anywhere in the file. */
  | 'public'
  /** Gated by `middleware` on a layout it is nested under in `app/routes.ts`. */
  | 'gated-layout'
  /** Gated by a check written in the file itself: its own `middleware` export, or a session read in its loader or action. */
  | 'gated-inline'
  /**
   * An address of the old app. It says to everybody that it has ended, and reads no session, no body and no row,
   * so there is nothing to gate and nothing it could start.
   */
  | 'ended'
  /** A `/api/v1/*` resource route authenticated by an API key, through `requireSuperadminApiKey`. */
  | 'bearer-token'
  /** A helper module that happens to live under `app/routes/`. It is imported, never routed. */
  | 'module';

export interface RouteClassification {
  access: RouteAccess;
  /** Why, in one line. A category on its own does not tell the next reader where to look. */
  reason: string;
}

/**
 * The manifest. Every file under `app/routes/` appears exactly once.
 *
 * `satisfies` rather than an annotation, so the key set stays a literal type
 * and a lookup for a path that is not here is a compile error rather than
 * `undefined`.
 */
export const ROUTE_CLASSIFICATION = {
  // ── The app shell ──────────────────────────────────────────────────────
  '_app.tsx': {
    access: 'public',
    reason:
      'The layout of the static app. Every path under it is answered with the same bytes, which hold nobody\'s data, so there is nothing to gate. No route under it may export a `loader` or an `action`: tests/unit/shell/app-routes.test.ts.',
  },
  'redirects.tsx': {
    access: 'public',
    reason: 'Sends an old app path to the screen that replaced it, in the browser. The target decides for itself.',
  },
  '_doc.tsx': {
    access: 'public',
    reason:
      'The layout of the pages that the server writes per request. It carries no gate: the account doors and the legal pages sit under it and have to answer a caller with no session.',
  },
  '_doc.screens.tsx': {
    access: 'public',
    reason:
      'The chrome of the server pages that look like the app. It carries no gate, because `/account` and `/attribution` answer everybody.',
  },
  '_auth-shell.tsx': {
    access: 'public',
    reason:
      'The chrome around the five account doors, and nothing else. It carries no middleware and refuses nobody: it exists to give those screens a viewport-centred container without the app shell sidebar.',
  },
  'translate.tsx': {
    access: 'public',
    reason:
      'The index of the static app. It translates on the device and has no loader and no action, so no text a visitor types can start work on the server. `tests/unit/page/routes.test.ts` holds that.',
  },
  'account.tsx': {
    access: 'public',
    reason:
      'Reports the signed-out state rather than ending it. Its loader answers `null` for an anonymous visitor and never redirects.',
  },
  'account.access.tsx': {
    access: 'gated-inline',
    reason:
      'Checks `CONFIG.mcp.enabled` and calls `resolveUser` in both its loader and action, redirecting signed-out callers to `/sign-in`.',
  },
  'oauth.authorize.tsx': {
    access: 'gated-inline',
    reason:
      'Checks `CONFIG.mcp.enabled` and calls `resolveUser` in both its loader and action, redirecting signed-out callers to `/sign-in` before showing or acting on OAuth 2.1 consent.',
  },
  'sign-up.tsx': {
    access: 'public',
    reason:
      'Asks for a sign-up link when `SIGN_UP=open`, and says that sign-up is closed otherwise. Both are for people without a session. Its loader sends a reader who ALREADY holds a session on to `/account`: it refuses nobody, it answers a finished question.',
  },
  'sign-in.tsx': {
    access: 'public',
    reason:
      'Where every gated redirect lands, and where the link to account creation lives. Its loader sends an already signed-in reader to `/account` and turns no signed-out caller away.',
  },
  'verify-email.tsx': {
    access: 'public',
    reason:
      'Where a sign-up link lands. A reader clicking it has no session by definition, so a gate here would refuse everybody it exists for. The token in the query string is the whole of the proof. The loader changes nothing, the post with a password spends it in one statement.',
  },
  'forgot-password.tsx': {
    access: 'public',
    reason:
      'The first half of a password reset, for a reader who cannot sign in. It answers the same sentence for a known and an unknown address, so it is open without being an oracle.',
  },
  'reset-password.tsx': {
    access: 'public',
    reason:
      'Where the reset link lands. Same argument as `verify-email.tsx`: the mailed token is the credential, and the reader holding it has no usable session.',
  },
  'sign-out.tsx': {
    access: 'public',
    reason:
      'Signing out must work from any state, including a broken one, so it refuses nobody. Its loader answers a GET with a redirect and changes nothing; only the POST ends a session, and its `clientAction` empties the device first.',
  },
  'offline.tsx': {
    access: 'public',
    reason:
      'The service-worker fallback. It renders with no network, which is not a state in which a session can be resolved.',
  },
  'attribution.tsx': {
    access: 'public',
    reason:
      'Who made what the app shows and runs. Some of the licences ask for this page, so everybody can read it. It reads no database.',
  },
  'history.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
  'settings.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },

  // ── The new screens of the local-first app ─────────────────────────────
  // Under `_app`: no loader, no action, and everything they show is on the device.
  'practice.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
  'grammar.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
  'vocabulary.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
  'vocabulary.$topic.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
  'talk.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
  'practice.session.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
  'practice.course.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
  'practice.course.$unitId.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
  'practice.talk.free.tsx': { access: 'public', reason: 'A screen of the static app. It talks to the model that the learner chose, never to our server.' },
  'practice.talk.$sceneId.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
  'practice.own.new.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device and talks to the account the learner brought, never to our server.' },
  'practice.own.$id.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
  'practice.own.$id.dialogue.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
  'practice.own.$id.$part.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
  'settings.connect.tsx': { access: 'public', reason: 'A screen of the static app, the way back from OpenRouter. It reads the device only.' },
  'practice.shared.tsx': { access: 'public', reason: 'A screen of the static app. It asks the public list of shared courses, which needs no account.' },
  'practice.shared.mine.tsx': { access: 'public', reason: 'A screen of the static app. It asks the server for what the signed-in account shared, and that endpoint checks the session itself.' },
  'practice.shared.$id.tsx': { access: 'public', reason: 'A screen of the static app. It asks for one public course, which needs no account.' },
  'saved.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
  'notes.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
  'notes.$id.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
  'check.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },

  // ── The public layout ──────────────────────────────────────────────────
  '_public.tsx': { access: 'public', reason: 'The chrome around the legal pages and the catch-all.' },
  'legal/imprint.tsx': {
    access: 'public',
    reason: 'A legal document. It is a legal requirement that it is reachable.',
  },
  'legal/privacy.tsx': { access: 'public', reason: 'A legal document.' },
  'legal/terms.tsx': { access: 'public', reason: 'A legal document.' },
  'browse.explanations.tsx': {
    access: 'ended',
    reason:
      'The public questions and answers, both addresses. Nothing is published any more. The rows stay in the database.',
  },
  '$.tsx': { access: 'public', reason: 'The 404. Every unmatched URL lands here, signed in or not.' },
  'healthcheck.ts': { access: 'public', reason: 'Read by Docker and by Gatus, neither of which holds a session.' },
  'api.ready.ts': {
    access: 'public',
    reason: 'Read by a deploy script without a session. It answers names and sizes from the public pack manifest.',
  },
  'api.me.ts': {
    access: 'public',
    reason: 'It answers who is signed in, and nobody is one of the answers. It shows a caller only their own account.',
  },
  'api.build.ts': {
    access: 'public',
    reason:
      'The version, commit and build time of this server, for the update ribbon in the app shell. It is deliberately not gated: a signed-out reader is looking at a page that can go stale too, and a gate here would leave them with a ribbon that never appears. The answer names nobody and reads nothing but a build stamp.',
  },

  // ── Helper modules that live under `app/routes/` ───────────────────────
  'legal/last-updated.ts': { access: 'module', reason: 'A date helper imported by the legal pages. Not a route.' },
  'legal/operator.ts': { access: 'module', reason: 'The operator details the legal pages render. Not a route.' },
  'legal/page-links.tsx': { access: 'module', reason: 'The shared cross-links between the legal pages. Not a route.' },

  // ── What a tab of the old build still asks for ─────────────────────────
  'api.ended.ts': {
    access: 'ended',
    reason: 'Every old address that has ended. The list is app/lib/ended-routes.ts, and nothing of the request is read.',
  },

  // ── The synced personal document ───────────────────────────────────────
  'api.v1.sync.blob.ts': {
    access: 'gated-inline',
    reason: 'Reads the session and answers 401 in JSON. The document belongs to one user.',
  },
  'api.v2.sync.push.ts': {
    access: 'gated-inline',
    reason: '`serveSync` answers 401 in JSON before the body is read. The account comes from the session only.',
  },
  'api.v2.sync.pull.ts': {
    access: 'gated-inline',
    reason: '`serveSync` answers 401 in JSON. The account comes from the session only.',
  },
  'api.v2.sync.carry-over.ts': {
    access: 'gated-inline',
    reason: '`serveSync` answers 401 in JSON. It copies the rows of the signed-in account only.',
  },
  'api.v2.headwords.languages.ts': {
    access: 'gated-inline',
    reason: '`serveSync` answers 401 in JSON. It reads the shared dictionary, no personal row.',
  },
  'api.v2.courses.ts': {
    access: 'public',
    reason: 'The list of shared courses that the owner made public. No session is read, and the bytes are the same for everybody.',
  },
  'api.v2.courses.$id.ts': {
    access: 'public',
    reason: 'One public course. Every other state answers 404, also for its own author.',
  },
  'api.v2.courses.$id.report.ts': {
    access: 'public',
    reason:
      'Anybody may report, a few times an hour from one network address. The session is read only when the person wants an answer.',
  },
  'api.v2.courses.mine.ts': {
    access: 'gated-inline',
    reason: '`serveSync` answers 401 in JSON. It reads the courses of the signed-in account only.',
  },
  'api.v2.courses.share.ts': {
    access: 'gated-inline',
    reason: '`serveSync` answers 401 in JSON before the body is read. The course waits until the owner says yes.',
  },
  'api.v2.courses.$id.take-back.ts': {
    access: 'gated-inline',
    reason: '`serveSync` answers 401 in JSON. A course of another account answers 404.',
  },

  // ── The REST surface for programs with a key ───────────────────────────
  'api.v1.api-keys.ts': { access: 'bearer-token', reason: 'requireSuperadminApiKey.' },
  'api.v1.api-keys.$id.ts': { access: 'bearer-token', reason: 'requireSuperadminApiKey.' },
  'api.v1.admin.db.check.ts': { access: 'bearer-token', reason: 'requireSuperadminApiKey.' },
  'api.v1.admin.db.pool.ts': { access: 'bearer-token', reason: 'requireSuperadminApiKey.' },
  'api.v1.admin.db.tables.ts': { access: 'bearer-token', reason: 'requireSuperadminApiKey.' },
  'api.v1.admin.db.describe.$table.ts': { access: 'bearer-token', reason: 'requireSuperadminApiKey.' },
  'api.v1.admin.db.query.ts': { access: 'bearer-token', reason: 'requireSuperadminApiKey.' },

  // ── The operator screens under `/super/` ───────────────────────────────
  '_super.tsx': { access: 'gated-layout', reason: 'Carries `authMiddleware` then `superadminMiddleware`.' },
  'super/index-redirect.ts': {
    access: 'gated-layout',
    reason:
      'Under `_super`. A hop from `/super` to `/super/courses`, refused before it runs for anyone who is not a superadmin.',
  },
  'super/courses.tsx': {
    access: 'gated-layout',
    reason: 'Under `_super`. Its loader calls `requireSuperadmin` as well.',
  },
  'super/courses.$id.tsx': {
    access: 'gated-layout',
    reason: 'Under `_super`. Its loader and its action call `requireSuperadmin` as well, because it decides what the public sees.',
  },
  'super/whoami-ip.tsx': { access: 'gated-layout', reason: 'Under `_super`.' },
} as const satisfies Record<string, RouteClassification>;

/** Every classified path, for the completeness test and for a reader counting them. */
export const CLASSIFIED_ROUTE_FILES: readonly string[] = Object.keys(ROUTE_CLASSIFICATION);
