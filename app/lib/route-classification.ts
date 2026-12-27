/**
 * Every file under `app/routes/`, and how it decides whether a caller may see
 * it (M184, ADR-0009).
 *
 * WHY A MANIFEST AT ALL, WHEN THE ROUTING TREE ALREADY SAYS MOST OF THIS.
 *   Because it does not say all of it. Some gates are invisible in `routes.ts`:
 *   a file can carry its own check, a `/api/v1/*` route answers to a bearer
 *   token rather than to a session, and an `ended` route answers nobody at all.
 *   A reader auditing "what can an anonymous stranger reach" would otherwise
 *   have to open seventy files to find out, and the first draft of this
 *   milestone proved what happens when somebody reads the tree and stops: it
 *   gated `/search` (now `/translate`) and left `/?q=` open, which is the same loader.
 *
 *   The second job is the one the test does: a new route file that nobody
 *   classified fails `tests/unit/route-classification-completeness.test.ts`.
 *   The failure is the point. It does not check that the classification is
 *   RIGHT, which no static check could, it checks that somebody was made to
 *   think about it before the file could ship.
 *
 * WHAT THIS MODULE IS NOT. It is not a gate and nothing enforces anything from
 * it at runtime. A rule that read this map to decide access would be keyed on
 * the path, and a path-keyed rule is exactly the defect M184 exists to remove:
 * `/` and `/translate` were two paths over one file then, and no map keyed on
 * either of them could describe that file's real rule. The gates live where the
 * decision is made, this map records where to find them.
 *
 * KEYS ARE PATHS RELATIVE TO `app/routes/`, with forward slashes, exactly as
 * the completeness test lists them from the file system.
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
  /**
   * A rule keyed on the REQUEST inside the file's own loader, where an empty
   * `q` is a PUBLIC landing page and any non-empty `q` requires an account.
   *
   * NO FILE IS THIS TODAY. `translate.tsx` was until M199, and it has no loader
   * at all now.
   *
   * The category stays for the reason `unrouted` does. It is the shape of a
   * real mistake: `translate.tsx` was one file under TWO route ids, `/` and
   * `/translate`, and a path-keyed rule gated the alias and left the primary
   * URL open once already. If a public landing state ever comes back
   * to a half-gated screen, it is this and not `public`.
   */
  | 'landing-loader-split'
  /** Gated by `middleware` on a layout it is nested under in `app/routes.ts`. */
  | 'gated-layout'
  /** Gated by a check written in the file itself: its own `middleware` export, or a session read in its loader or action. */
  | 'gated-inline'
  /**
   * Answers 410 to everybody, whoever asks. It reads no session, no body and no
   * row, so there is nothing to gate and nothing it could start.
   *
   * These routes started a billed run or sent a reader's text or voice to a
   * provider, or they stored searches and votes, or they were the public questions.
   * They stay registered because an old tab understands this answer better than a 404.
   * `tests/unit/no-reader-reaches-a-provider.test.ts` holds all of it.
   */
  | 'ended'
  /** A `/api/v1/*` resource route authenticated by an API key, through `requireApiKey` or `requireSuperadminApiKey`. */
  | 'bearer-token'
  /** A helper module that happens to live under `app/routes/`. It is imported, never routed. */
  | 'module'
  /**
   * A route-shaped file that `app/routes.ts` does not register. Unreachable.
   * NO FILE IS THIS TODAY: the one that was, `_admin.tsx`, was deleted with the
   * rest of the org surface by M189 (ADR-0010). The category stays because the
   * next inherited leftover has to be classified as something, and calling one
   * `gated-layout` because it looks like one is how a dead file gets read as a
   * live gate.
   */
  | 'unrouted'
  /**
   * An old screen or endpoint that was taken out of `app/routes.ts` ON PURPOSE,
   * while its file stays in the tree with the tests that read it. Unreachable.
   *
   * `unrouted` is a leftover nobody decided about. This is a decision: the file
   * is frozen, nothing may link to it, and linking it again means choosing a
   * live category first, because the gate it relied on may have been the layout
   * it no longer sits in. The reason names what replaced it.
   */
  | 'unlinked'
  /**
   * Registered by `app/routes.ts` only when `NODE_ENV` is not `production`, so
   * a production build has no such route, and the file's own loader answers 404
   * if one is reached anyway. Its own category because none of the others is
   * true of it: it is neither public, since production cannot serve it, nor
   * gated, since no session is involved in refusing it.
   */
  | 'dev-only';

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
  '_app.gated.tsx': {
    access: 'unlinked',
    reason:
      'It put the account gate in front of the screens that read a loader. None of them is served any more, and the static app has no server request that a gate could stand in.',
  },
  'translate.tsx': {
    access: 'public',
    reason:
      'The index of the static app. It translates on the device and has no loader and no action, so no text a visitor types can start work on the server. `tests/unit/page/routes.test.ts` holds that.',
  },
  'welcome.tsx': {
    access: 'unlinked',
    reason:
      'The front door for a reader without an account. The app needs no account, so `redirects.tsx` sends `/welcome` to `/`.',
  },
  'search-redirect.ts': {
    access: 'unlinked',
    reason:
      'It answered `/search` with a server redirect. `redirects.tsx` does that in the browser now, because `/search` is a path of the static app.',
  },
  'account.tsx': {
    access: 'public',
    reason:
      'Reports the signed-out state rather than ending it. Its loader answers `null` for an anonymous visitor and never redirects.',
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
  'lists.tsx': {
    access: 'unlinked',
    reason:
      'The notebook shows the lists as filters. `redirects.tsx` sends `/lists` to `/saved`.',
  },
  'lists.$listId.tsx': {
    access: 'unlinked',
    reason:
      'The notebook shows one list as a filter. `redirects.tsx` sends the address to `/saved#list=`.',
  },
  'favourites.tsx': {
    access: 'unlinked',
    reason:
      'The notebook holds the starred words. `redirects.tsx` sends `/favourites` to `/saved`.',
  },
  'history.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
  'settings.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },

  // ── The new screens of the local-first app ─────────────────────────────
  // Under `_app`: no loader, no action, and everything they show is on the device.
  'practice.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
  'practice.session.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
  'practice.course.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
  'practice.course.$unitId.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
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

  // ── What a tab of an old build still asks for ──────────────────────────
  'api.enrichment.$headwordId.ts': {
    access: 'public',
    reason: 'The read-only poll a pending panel drives. It reads the cache, it never enqueues, so it spends nothing.',
  },
  'api.enrichment-vote.ts': {
    access: 'ended',
    reason:
      'A vote on a written explanation, where a bad score could order a billed second run.',
  },
  'api.enrichment-request.$headwordId.ts': { access: 'ended', reason: 'It started a billed explanation of a word.' },
  'api.translation-vote.ts': { access: 'ended', reason: 'It stored a vote on a translated word.' },
  'api.explanation-vote.ts': { access: 'ended', reason: 'It stored a vote on a written answer.' },
  'api.search-history.ts': { access: 'ended', reason: 'It stored the searches of a reader.' },
  'api.quiz-deck.ts': {
    access: 'gated-inline',
    reason:
      'Its loader calls `resolveUser` first and answers an empty deck to a signed-out caller. It reads the rows of the reader the cookie names and the shared words of the pair, and it starts nothing.',
  },
  'api.translation.$headwordId.ts': {
    access: 'public',
    reason:
      'The read-only poll the translation pane drives. It resolves the panel and never enqueues, so it spends nothing. It serves what the entry at the same id already serves anyone.',
  },
  'api.translation.$headwordId.retry.ts': { access: 'ended', reason: 'It started a billed translation of a word.' },
  'api.translation.$headwordId.reject.ts': {
    access: 'ended',
    reason:
      'It recorded that a translation is wrong and could order a billed second run.',
  },
  'api.translation-phrase.ts': {
    access: 'gated-inline',
    reason:
      'It exports `middleware = [authMiddleware]`, which under `/api/` refuses with a 401 in JSON. It reads the state of one sentence and starts nothing. No public page serves a translated sentence, so reading one needs an account.',
  },
  'api.translation-phrase.retry.ts': { access: 'ended', reason: 'It sent a typed sentence to a model.' },
  'api.explain.ts': { access: 'ended', reason: 'It reported where the answer to a typed question stood.' },
  'api.explain.retry.ts': { access: 'ended', reason: 'It sent a typed question to a model.' },
  'api.rooms.$id.ts': {
    access: 'gated-inline',
    reason:
      'It exports `middleware = [authMiddleware]`, which under `/api/` refuses with a 401 in JSON. It never enqueues, and it reads the owner\'s room only.',
  },
  'api.rooms.$id.retry.ts': { access: 'ended', reason: 'It started a billed build of a room.' },
  'api.v1.transcribe.ts': { access: 'ended', reason: 'It sent a recording to a model.' },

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

  // ── The bearer-token REST surface, inherited from ts-factory-stack ─────
  'api.v1.api-keys.ts': { access: 'bearer-token', reason: 'requireSuperadminApiKey.' },
  'api.v1.api-keys.$id.ts': { access: 'bearer-token', reason: 'requireSuperadminApiKey.' },
  'api.v1.admin.db.check.ts': { access: 'bearer-token', reason: 'requireSuperadminApiKey.' },
  'api.v1.admin.db.pool.ts': { access: 'bearer-token', reason: 'requireSuperadminApiKey.' },
  'api.v1.admin.db.tables.ts': { access: 'bearer-token', reason: 'requireSuperadminApiKey.' },
  'api.v1.admin.db.describe.$table.ts': { access: 'bearer-token', reason: 'requireSuperadminApiKey.' },
  'api.v1.admin.db.query.ts': { access: 'bearer-token', reason: 'requireSuperadminApiKey.' },
  'api.v1.translate.ts': {
    access: 'bearer-token',
    reason:
      'requireApiKey, then a 410 for every key that is not a superadmin key. It may start a billed run.',
  },
  'api.v1.translation-votes.ts': { access: 'bearer-token', reason: 'requireSuperadminApiKey.' },
  // The quiz scaffold pool's delete-by-pair escape hatch (M203/04). Superadmin
  // only, the same tier as revoking an API key: it removes shared,
  // model-written content every reader of the pair sees.
  'api.v1.quiz-scaffold.ts': { access: 'bearer-token', reason: 'requireSuperadminApiKey.' },

  // ── The operator screens under `/super/` ───────────────────────────────
  // What is left of the inherited admin surface. The org tree, `/dashboard`,
  // `/select-org`, `/create-org`, `/super/orgs` and `/super/users` were deleted
  // by M189 with their tables (ADR-0010), and `_auth.tsx` went with them.
  '_super.tsx': {
    access: 'gated-layout',
    reason:
      'Carries `authMiddleware` then `superadminMiddleware`. A top-level layout since M189: it no longer nests under `_auth`.',
  },
  'super/index-redirect.ts': {
    access: 'gated-layout',
    reason:
      'Under `_super`. A hop from `/super` to `/super/llm`, refused before it runs for anyone who is not a superadmin.',
  },
  'super/llm.tsx': { access: 'gated-layout', reason: 'Under `_super`.' },
  'super/explanations.tsx': {
    access: 'gated-layout',
    reason:
      'Under `_super`. What readers reported on the public questions while there were some, and what was taken down. Its action reads the operator out of the context `authMiddleware` filled, so it cannot run for a caller the layout did not admit.',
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
