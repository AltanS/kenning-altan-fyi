/**
 * Every file under `app/routes/`, and how it decides whether a caller may see
 * it (M184, ADR-0009).
 *
 * WHY A MANIFEST AT ALL, WHEN THE ROUTING TREE ALREADY SAYS MOST OF THIS.
 *   Because it does not say all of it, and the parts it leaves out are the ones
 *   that cost money. Three of this app's gates are invisible in `routes.ts`:
 *   `translate.tsx` decides per REQUEST inside its loader, `api.v1.transcribe.ts`
 *   and `api.enrichment-vote.ts` each carry their own check in the file, and
 *   the `/api/v1/*` routes answer to a bearer token rather than to a session.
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
   * NO FILE IS THIS TODAY. `translate.tsx` and `explain.tsx` both were until
   * M199, which gave a visitor with no account a front door of their own at
   * `/welcome`. There is no public landing state left on either screen, so
   * `translate.tsx` is `gated-inline` and `explain.tsx` is `gated-layout`.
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
  '_app.home.tsx': {
    access: 'public',
    reason: 'The index of the static app. It reads nothing on the server.',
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
      'The chrome of the server pages that look like the app. It carries no gate, because `/account` and `/attribution` answer everybody. The screens that need an account sit under `_app.gated` inside it.',
  },
  '_auth-shell.tsx': {
    access: 'public',
    reason:
      'The chrome around the five account doors, and nothing else. It carries no middleware and refuses nobody: it exists to give those screens a viewport-centred container without the app shell sidebar.',
  },
  '_app.gated.tsx': {
    access: 'gated-layout',
    reason:
      'The pathless layout that carries the account middleware. Everything nested under it inherits the gate. It sits under `_doc.screens`, never under `_app`: a middleware needs a server request, and the static app has none.',
  },
  'translate.tsx': {
    access: 'gated-inline',
    reason:
      'The request-keyed rule at the top of its loader: an empty `q` hops to `/welcome` and any other `q` to `/sign-in?next=`, so no signed-out caller is served. It sits OUTSIDE `_app.gated` on purpose, because that gate would show a stranger a sign-in form instead of the front door. The loader rule is therefore the only gate: deleting it reopens `/translate?q=`, which is the hole M184 closed.',
  },
  'explain.tsx': {
    access: 'gated-layout',
    reason:
      'Under `_app.gated` since M199. It was `landing-loader-split` until then, and the request-keyed rule in its own loader is deliberately left in place: redundant under the layout, harmless, and the thing that still holds if the route is ever moved back out.',
  },
  'welcome.tsx': {
    access: 'public',
    reason:
      'The front door, and the one screen a visitor with no account is meant to see. Its loader sends a reader who ALREADY holds a session on to `/`: it refuses nobody, it answers a finished question, exactly as `sign-in.tsx` does.',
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
  'entry.$headwordId.tsx': {
    access: 'gated-layout',
    reason: 'Under `_app.gated`. It enqueues enrichment, so leaving it public would move the hole here from `/?q=`.',
  },
  'attribution.tsx': {
    access: 'public',
    reason: 'The sources and their licences. Everybody who can see the data has to be able to read them.',
  },
  'lists.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
  'lists.$listId.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
  'lists.$listId.review.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
  'review.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
  'rooms.tsx': {
    access: 'gated-layout',
    reason: 'Under `_app.gated`. Its action can start a billed room build, and the rows belong to one account.',
  },
  'rooms.$id.tsx': {
    access: 'gated-layout',
    reason: 'Under `_app.gated`. One room, read by its owner only, and any other id answers 404.',
  },
  'explanations.tsx': {
    access: 'gated-layout',
    reason:
      'Under `_app.gated`. The rows are free text this reader typed, so the gate is the whole point rather than a formality.',
  },
  'explanations.$id.tsx': {
    access: 'gated-layout',
    reason:
      'Under `_app.gated`, and gated a second time by the query: `getExplanationAsk` matches the user AND the id, so another account\'s row reads as a 404. Its loader resolves the panel READ-ONLY and can never enqueue. Its two authorship switches are gated a THIRD time, against `explanation_authorship` rather than against the ask: `resolveOwnAuthorship` turns the ask id into the explanation it resolves to right now and answers null unless that row names this reader, so a reader served an answer somebody else authored sees no switch and its action writes nothing.',
  },
  'favourites.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
  'history.tsx': { access: 'gated-layout', reason: 'Under `_app.gated`.' },
  'quiz.tsx': {
    access: 'public',
    reason: 'A screen of the static app. It reads the device and `/api/quiz-deck`, which refuses a caller without an account.',
  },
  'settings.tsx': { access: 'gated-layout', reason: 'Under `_app.gated`.' },

  // ── The new screens of the local-first app ─────────────────────────────
  // Under `_app`: no loader, no action, and everything they show is on the device.
  'practice.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
  'practice.session.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
  'practice.course.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
  'practice.course.$unitId.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
  'practice.talk.$sceneId.tsx': { access: 'public', reason: 'A screen of the static app. It reads the device only, so there is nothing to gate.' },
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
    access: 'public',
    reason:
      'The public list of answered questions (M200). Under `_public`, which carries no middleware, and the file exports no gate of its own: its loader reads `resolveUser` only to decide whether the footer offers the two doors or a link back to the app, and answers a request with no cookie in full. The loader is read only and can never enqueue, so an anonymous caller spends nothing. The rows it may show are decided by `app/models/explanation-browse.server.ts`, whose parameter list has no reader-shaped slot at all.',
  },
  'browse.explanations.$id.tsx': {
    access: 'public',
    reason:
      'One public answer (M200), same layout and same argument as the list beside it. Its own `action` records a report and is the one gated half: it calls `resolveUser` first and answers a plain `unauthenticated` object rather than a thrown redirect, because a stranger is legitimately looking at this page and a redirect would be the wrong refusal. Every reason it will not serve a row, including a hidden or un-listed one, is the same 404.',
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

  // ── The enrichment endpoints a rendered page talks to ──────────────────
  'api.enrichment.$headwordId.ts': {
    access: 'public',
    reason: 'The read-only poll a pending panel drives. It reads the cache, it never enqueues, so it spends nothing.',
  },
  'api.enrichment-vote.ts': {
    access: 'gated-inline',
    reason:
      'Its action calls `requireVoterAccount` first and answers 401 before any path that could reach `enqueueEnrichment` on a downvote.',
  },
  'api.enrichment-request.$headwordId.ts': {
    access: 'gated-inline',
    reason:
      'It exports `middleware = [authMiddleware]`, which under `/api/` refuses with a 401 in JSON. It queues a billed enrichment job, through the same rate limit and budget guard a page load runs, so it is the half of the enrichment pair that needs an account.',
  },
  'api.translation-vote.ts': {
    access: 'gated-inline',
    reason:
      'Its action calls `requireVoterAccount` first and answers 401 before it reads the body, so a signed-out post learns nothing from a well-formed one. It records a vote and starts no work, so there is nothing behind the gate to spend.',
  },
  'api.explanation-vote.ts': {
    access: 'gated-inline',
    reason:
      'Its action calls `requireVoterAccount` first and answers 401 before it reads the body, so a signed-out post learns nothing from a well-formed one. It records a vote and starts no work, so there is nothing behind the gate to spend.',
  },
  'api.search-history.ts': {
    access: 'gated-inline',
    reason:
      'Its action calls `resolveUser` first and answers 401 before it reads the body, so a signed-out post learns nothing from a well-formed one. Every row it writes belongs to the reader the cookie names, so there is no version of it that works without an account.',
  },
  'api.quiz-deck.ts': {
    access: 'gated-inline',
    reason:
      'Its loader calls `resolveUser` first and answers an empty deck for a signed-out caller rather than 401, because the fetch behind it has no navigation to fail: every row it would otherwise read (search history, explanation asks) belongs to the reader the cookie names, and it may enqueue a billed scaffold run, so there is nothing useful or spendable here without an account.',
  },
  'api.translation.$headwordId.ts': {
    access: 'public',
    reason:
      'The read-only poll the translation pane drives. It resolves the panel and never enqueues, so it spends nothing. It serves what the entry at the same id already serves anyone.',
  },
  'api.translation.$headwordId.retry.ts': {
    access: 'gated-inline',
    reason:
      'It exports `middleware = [authMiddleware]`, which under `/api/` refuses with a 401 in JSON. It starts a billed run, so it is the one half of the translation pair that needs an account.',
  },
  'api.translation.$headwordId.reject.ts': {
    access: 'gated-inline',
    reason:
      'It exports `middleware = [authMiddleware]`, and its action reads the account before the body. A rejection row names the reader who wrote it, and the rejection may order a billed re-run, so neither half of it works without an account.',
  },
  'api.translation-phrase.ts': {
    access: 'gated-inline',
    reason:
      'It exports `middleware = [authMiddleware]`, which under `/api/` refuses with a 401 in JSON. It never enqueues, but no public surface serves a translated sentence, so reading one needs the account every search needs.',
  },
  'api.translation-phrase.retry.ts': {
    access: 'gated-inline',
    reason:
      'It exports `middleware = [authMiddleware]`. It starts a billed phrase run, so it is the half of the phrase pair that spends money.',
  },
  'api.explain.ts': {
    access: 'gated-inline',
    reason:
      'It exports `middleware = [authMiddleware]`, which under `/api/` refuses with a 401 in JSON. It never enqueues, but no public surface serves an explanation, so reading one needs an account.',
  },
  'api.explain.retry.ts': {
    access: 'gated-inline',
    reason:
      'It exports `middleware = [authMiddleware]`. It starts a billed explain run, so it is the half of the explain pair that spends money.',
  },
  'api.rooms.$id.ts': {
    access: 'gated-inline',
    reason:
      'It exports `middleware = [authMiddleware]`, which under `/api/` refuses with a 401 in JSON. It never enqueues, and it reads the owner\'s room only.',
  },
  'api.rooms.$id.retry.ts': {
    access: 'gated-inline',
    reason:
      'It exports `middleware = [authMiddleware]`. It starts a billed room build for the owner of the room.',
  },
  'api.v1.transcribe.ts': {
    access: 'gated-inline',
    reason:
      'Its action reads the session first and answers a 401 refusal in JSON. A redirect would be unusable to the `fetch` that calls it.',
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

  // ── The bearer-token REST surface, inherited from ts-factory-stack ─────
  'api.v1.api-keys.ts': { access: 'bearer-token', reason: 'requireSuperadminApiKey.' },
  'api.v1.api-keys.$id.ts': { access: 'bearer-token', reason: 'requireSuperadminApiKey.' },
  'api.v1.admin.db.check.ts': { access: 'bearer-token', reason: 'requireSuperadminApiKey.' },
  'api.v1.admin.db.pool.ts': { access: 'bearer-token', reason: 'requireSuperadminApiKey.' },
  'api.v1.admin.db.tables.ts': { access: 'bearer-token', reason: 'requireSuperadminApiKey.' },
  'api.v1.admin.db.describe.$table.ts': { access: 'bearer-token', reason: 'requireSuperadminApiKey.' },
  'api.v1.admin.db.query.ts': { access: 'bearer-token', reason: 'requireSuperadminApiKey.' },
  // The product's own verb over the API (M195/03). An ORDINARY key, not a
  // superadmin one: translating is what this application is for, and every
  // spend guard the screen applies runs inside the shared resolver behind it.
  'api.v1.translate.ts': { access: 'bearer-token', reason: 'requireApiKey.' },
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
      'Under `_super`. The moderation queue for the public browse pages: it takes a question off them and puts it back. Its action reads the operator out of the context `authMiddleware` filled, so it cannot run for a caller the layout did not admit.',
  },
  'super/whoami-ip.tsx': { access: 'gated-layout', reason: 'Under `_super`.' },
} as const satisfies Record<string, RouteClassification>;

/** Every classified path, for the completeness test and for a reader counting them. */
export const CLASSIFIED_ROUTE_FILES: readonly string[] = Object.keys(ROUTE_CLASSIFICATION);

/**
 * The files an anonymous request can reach in full.
 *
 * `landing-loader-split` is deliberately NOT in here: half of such a file is
 * public and half of it is not, and a list that called it either would be a
 * lie in one direction or the other. No file is that category today, and the
 * filter stays keyed on `public` rather than on "everything but the gated
 * ones" so that the next one to arrive is excluded without anybody
 * remembering to exclude it.
 */
export const PUBLIC_ROUTE_FILES: readonly string[] = Object.entries(ROUTE_CLASSIFICATION)
  .filter(([, classification]) => classification.access === 'public')
  .map(([file]) => file);
