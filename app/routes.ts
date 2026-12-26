import { type RouteConfig, route, layout, index } from '@react-router/dev/routes';

export default [
  // =============================================================================
  // Public Routes (No Auth Required)
  // =============================================================================
  route('/healthcheck', 'routes/healthcheck.ts'),

  // =============================================================================
  // REST API v1 (Bearer token auth, JSON only)
  // =============================================================================
  route('/api/v1/api-keys', 'routes/api.v1.api-keys.ts'),
  route('/api/v1/api-keys/:id', 'routes/api.v1.api-keys.$id.ts'),
  // The `workflows`, `users`, `orgs`, `data-sources` and `metric-events`
  // endpoints stood here until M189 (ADR-0010). The workflow TABLES live on,
  // because enrichment writes them and the CLI reads them; the REST surface
  // over them had no caller at all.

  // The product's own verb, over the API (M195/03). ONE endpoint answers a word
  // and a sentence, and the body carries no `kind`: the branch is decided by the
  // same `normalizeQuery` call the search loader makes, so the API and the
  // screen can never disagree about what a phrase is. It is a bearer-token route
  // rather than a session one because its caller is a script or the CLI, not a
  // fetcher inside a rendered page, which is the same line `/api/v1/transcribe`
  // sits on the other side of.
  route('/api/v1/translate', 'routes/api.v1.translate.ts'),
  // The operator's complaint queue, the rows `/super/llm` renders. Superadmin
  // only: a score is an operator's instrument here, never public data.
  route('/api/v1/translation-votes', 'routes/api.v1.translation-votes.ts'),
  // The quiz scaffold pool's delete-by-pair escape hatch (M203/04, ADR-0012).
  // Superadmin only, the same tier as revoking an API key: it removes shared,
  // model-written content every reader of the pair sees.
  route('/api/v1/quiz-scaffold', 'routes/api.v1.quiz-scaffold.ts'),

  // DB admin endpoints (superadmin only)
  route('/api/v1/admin/db/check', 'routes/api.v1.admin.db.check.ts'),
  route('/api/v1/admin/db/pool', 'routes/api.v1.admin.db.pool.ts'),
  route('/api/v1/admin/db/tables', 'routes/api.v1.admin.db.tables.ts'),
  route('/api/v1/admin/db/describe/:table', 'routes/api.v1.admin.db.describe.$table.ts'),
  route('/api/v1/admin/db/query', 'routes/api.v1.admin.db.query.ts'),

  // =============================================================================
  // The synced personal document (M191)
  // =============================================================================
  // One resource route, no UI. Sign-up, sign-in and the two mailed links are
  // ordinary page routes with server actions now: the browser derives nothing
  // and posts a form, so there is no client-side ceremony for a JSON endpoint
  // to serve. The endpoints that served it, `/api/v1/auth/*` and
  // `/api/v1/sync/key-records`, went with the encrypted layer.
  route('/api/v1/sync/blob', 'routes/api.v1.sync.blob.ts'),

  // Voice input's server half: a recorded clip in, a line of text out. It sits
  // under `/api/v1/` for the flat naming, NOT for the bearer token: the caller
  // is a browser with no Web Speech API, not an API client.
  //
  // GATED INLINE since M184, by its own account check rather than by a layout:
  // it is a resource route with no chrome and it must answer a refusal in JSON,
  // because a `fetch` cannot make sense of a redirect to a sign-in page. The
  // per-IP and per-session hourly limits and the daily budget cap all stay
  // behind that check, as defence in depth.
  route('/api/v1/transcribe', 'routes/api.v1.transcribe.ts'),

  // What build this server is running. PUBLIC and unauthenticated, like
  // `/healthcheck` and unlike every other `/api/` route here: its caller is the
  // update ribbon in the app shell, which has to work for a reader who is
  // signed out as much as for one who is not, and its answer names nobody. It
  // sits outside `/api/v1/` because it is not part of the bearer-token REST
  // surface an API client talks to.
  route('/api/build', 'routes/api.build.ts'),

  // Who is signed in. PUBLIC, because "nobody" is one of its answers: the app is
  // one static document and asks this after its first paint.
  route('/api/me', 'routes/api.me.ts'),
  // Whether the files of the pack manifest are on the volume. It is not the
  // health check: a restart cannot bring a missing file back.
  route('/api/ready', 'routes/api.ready.ts'),

  // =============================================================================
  // Sync version 2: single rows instead of one document
  // =============================================================================
  // Every one of them runs the same checks first, in `app/middleware/sync/serve.ts`:
  // method, protocol version, session, expected account, request limit.
  // `/api/v1/sync/blob` above stays for the app builds that still use it.
  route('/api/v2/sync/push', 'routes/api.v2.sync.push.ts'),
  route('/api/v2/sync/pull', 'routes/api.v2.sync.pull.ts'),
  route('/api/v2/sync/carry-over', 'routes/api.v2.sync.carry-over.ts'),
  route('/api/v2/headwords/languages', 'routes/api.v2.headwords.languages.ts'),

  // Public and read only, unlike the bearer-token `/api/v1/*` routes above.
  route('/api/enrichment/:headwordId', 'routes/api.enrichment.$headwordId.ts'),

  // A public POST, gated by the SESSION rather than by a bearer token: the
  // caller is a fetcher inside an already-rendered entry page, not an API
  // client. The path deliberately sits BESIDE `/api/enrichment/`, not under it:
  // as `/api/enrichment/vote` it would be shadowed by the `:headwordId` dynamic
  // segment above and every vote would reach the poll loader instead.
  route('/api/enrichment-vote', 'routes/api.enrichment-vote.ts'),

  // The "Write the explanation" button's POST (M209). It sits BESIDE
  // `/api/enrichment/`, for the reason the vote route does: as
  // `/api/enrichment/request/:headwordId` the `:headwordId` segment above would
  // swallow it. It spends, so it carries `authMiddleware` in the file, and it
  // runs the same two guards (rate limit, budget) a page load does.
  route('/api/enrichment-request/:headwordId', 'routes/api.enrichment-request.$headwordId.ts'),

  // The translation pane's two halves (M193/02). The GET is public and read
  // only, exactly like `/api/enrichment/:headwordId`: it reports where a pair
  // stands and never enqueues, because the pane polls it every three seconds.
  // The retry POST is the only other place a translation run is ever started,
  // and it carries `authMiddleware` in the file: it spends money, so it needs an
  // account, and under `/api/` that middleware refuses with a 401 in JSON rather
  // than a redirect a `fetch` could not act on.
  //
  // THE RETRY PATH SITS UNDER THE DYNAMIC SEGMENT, NOT BESIDE IT, and that is
  // safe here where `/api/enrichment-vote` was not: `retry` is a THIRD segment,
  // so it cannot be swallowed by `:headwordId`, which matches exactly one.
  // The vote on ONE translated word (M194/03). It sits BESIDE `/api/translation/`
  // for the reason the enrichment vote sits beside `/api/enrichment/`: as
  // `/api/translation/vote` the `:headwordId` segment below would swallow it and
  // every vote would reach the poll loader instead of the action.
  route('/api/translation-vote', 'routes/api.translation-vote.ts'),
  // The reader's own search log, written from the screen that ran the search.
  // Session-authenticated, like every other fetcher route here: its caller is a
  // component inside a rendered page, not a script. The two screens that RENDER
  // the log read it through their own loaders, so this path only writes.
  route('/api/search-history', 'routes/api.search-history.ts'),
  // One quiz deck's server half: this reader's matching search history, their
  // answered `/explain` questions, and the shared scaffold pool for the pair
  // (M203). It resolves the session itself rather than sitting under
  // `_app.gated`, because `routes/quiz.tsx`'s `clientLoader` calls it with
  // `fetch`, the same way `routes/api.search-history.ts` is called from
  // `RecordSearch`.
  route('/api/quiz-deck', 'routes/api.quiz-deck.ts'),

  route('/api/translation/:headwordId', 'routes/api.translation.$headwordId.ts'),
  route('/api/translation/:headwordId/retry', 'routes/api.translation.$headwordId.retry.ts'),
  // Where a reader says the generated answer is wrong (M197). A THIRD segment,
  // like `retry` above and for the same reason: `:headwordId` matches exactly
  // one segment, so this path cannot be swallowed by it. It carries
  // `authMiddleware` in the file too, because it records a row against an
  // account and may order a paid re-run.
  route('/api/translation/:headwordId/reject', 'routes/api.translation.$headwordId.reject.ts'),

  // The same two halves for a typed SENTENCE (M195/01). Both sit BESIDE
  // `/api/translation/`, for the reason the vote route does: as
  // `/api/translation/phrase` the `:headwordId` segment above would swallow them
  // and every poll would reach the word loader. Both carry `authMiddleware` in
  // the file, and the GET is gated where the word poll is public: no public
  // surface serves a translated sentence, so an ungated read here would be a way
  // to reach this installation's paid answers without ever signing in.
  route('/api/translation-phrase', 'routes/api.translation-phrase.ts'),
  route('/api/translation-phrase/retry', 'routes/api.translation-phrase.retry.ts'),

  // The same two halves for a typed QUESTION (M198). Both carry
  // `authMiddleware` in the file, for the reason the phrase pair does: no public
  // surface serves an explanation, so an ungated read here would be a way to
  // reach this installation's paid answers without ever signing in. The retry
  // path sits under the `/api/explain` prefix as a SECOND segment, and nothing
  // dynamic stands above it, so there is no segment for it to be swallowed by.
  route('/api/explain', 'routes/api.explain.ts'),
  route('/api/explain/retry', 'routes/api.explain.retry.ts'),
  // The vote on ONE written explanation (M200/02). Flat, beside the other two
  // vote paths rather than under `/api/explain/`, for the reason they are flat:
  // a vote is an action on a row the reader already has, not a second read of
  // the question, and keeping the three votes side by side is what makes it
  // obvious they share a gate and a shape.
  route('/api/explanation-vote', 'routes/api.explanation-vote.ts'),

  // One topic room's two halves, the same shape as the explain pair. Both carry
  // `authMiddleware` in the file and both are filtered by the owner. The GET is
  // what the room page polls and it never enqueues; the retry POST is, with the
  // create form on `/rooms`, the only place a room build starts.
  route('/api/rooms/:id', 'routes/api.rooms.$id.ts'),
  route('/api/rooms/:id/retry', 'routes/api.rooms.$id.retry.ts'),

  // =============================================================================
  // The app: one static document, everything runs in the browser
  // =============================================================================
  // THE PATHS IN THIS BLOCK ARE `APP_PATHS` of `app/lib/shell/contract.ts`, and
  // a test holds the two together. Express answers every one of them with the
  // same bytes, so no route here may export a `loader` or an `action`, and none
  // needs an account: what a screen shows is on the device.
  layout('routes/_app.tsx', { id: '_app' }, [
    index('routes/translate.tsx'),
    route('/history', 'routes/history.tsx'),
    route('/practice', 'routes/practice.tsx'),
    route('/practice/session', 'routes/practice.session.tsx'),
    route('/practice/course', 'routes/practice.course.tsx'),
    route('/practice/course/:unitId', 'routes/practice.course.$unitId.tsx'),
    route('/practice/talk/:sceneId', 'routes/practice.talk.$sceneId.tsx'),
    route('/saved', 'routes/saved.tsx'),
    route('/notes', 'routes/notes.tsx'),
    route('/notes/:id', 'routes/notes.$id.tsx'),
    route('/settings', 'routes/settings.tsx'),
    route('/check', 'routes/check.tsx'),
    // Where the service worker sends a server page that it could not reach.
    route('/offline', 'routes/offline.tsx'),

    // The earlier screens that never had a server loader. They read the device's
    // own store, and they stay until Practice and Notebook have taken over what
    // they do. Then `redirects.tsx` answers their paths.
    route('/lists', 'routes/lists.tsx'),
    route('/lists/:listId', 'routes/lists.$listId.tsx'),
    route('/lists/:listId/review', 'routes/lists.$listId.review.tsx'),
    // The daily nudge's session. The three words it picks come from ANY list,
    // so there is no list id to hang them off: the entry ids travel in
    // `?entries=`, and the screen resolves them against the device's own store.
    route('/review', 'routes/review.tsx'),
    route('/favourites', 'routes/favourites.tsx'),
    // Favourites come from the device and the rest of the deck from
    // `/api/quiz-deck`, so offline it is a shorter deck, not an error.
    route('/quiz', 'routes/quiz.tsx'),

    // Every other old app path (`APP_REDIRECTS` of the contract).
    route('/search', 'routes/redirects.tsx'),
    route('/translate', 'routes/redirects.tsx', { id: 'redirects-translate' }),
  ]),

  // =============================================================================
  // Pages that the server writes for each request
  // =============================================================================
  layout('routes/_doc.tsx', { id: '_doc' }, [
    // POST only, and it has no component, so it needs no chrome. Its loader
    // answers a GET with a redirect and changes nothing, because a URL that
    // signs you out is a URL an image tag can visit. Its `clientAction` is what
    // empties the device, which is why signing out is a route of its own rather
    // than an intent on `/account`.
    route('/sign-out', 'routes/sign-out.tsx'),

    // ── In the app's own chrome ──────────────────────────────────────────
    layout('routes/_doc.screens.tsx', { id: '_doc_screens' }, [
      // Public, and it reports the signed-out state rather than ending it. Its
      // loader already answers `null` for an anonymous visitor and never
      // redirects, which is the contract a public account screen needs.
      route('/account', 'routes/account.tsx'),
      // Attribution is a licence obligation, so it has to be readable by anybody
      // who can see the data, and that is everybody now.
      route('/attribution', 'routes/attribution.tsx'),

      // TRANSITION, from here to the end of this layout: the old screens that
      // still read a loader (`SERVER_SCREENS` of the contract). Whoever removes
      // the loader moves the route up under `_app`.
      //
      // `/translate` STAYS OUTSIDE THE GATED BLOCK. Its own loader decides per
      // request: an empty `q` without an account goes to `/welcome`, any other
      // `q` to `/sign-in?next=`. Behind the gate a stranger who opens the app
      // would land on a sign-in form instead of the front door.
      layout('routes/_app.gated.tsx', { id: '_app_gated' }, [
        route('/explain', 'routes/explain.tsx'),
        // What this reader has asked, and one page per question (M198). The rows
        // live in `explanation_asks`, which carries the reader; the ANSWERS live
        // in the readerless `explanations` ledger. The gate is doing real work
        // here: these rows are free text a person typed.
        route('/explanations', 'routes/explanations.tsx'),
        route('/explanations/:id', 'routes/explanations.$id.tsx'),
        route('/entry/:headwordId', 'routes/entry.$headwordId.tsx'),
        route('/rooms', 'routes/rooms.tsx'),
        route('/rooms/:id', 'routes/rooms.$id.tsx'),
      ]),
    ]),

    // ── The account doors (M191/03) ──────────────────────────────────────
    // The same viewport-centred chrome `/legal/*` uses, and no navigation
    // sidebar. See `routes/_auth-shell.tsx` for why.
    //
    // ALL FIVE ARE PUBLIC AND ALL FIVE MUST BE. A reader creating an account has
    // no session, a reader clicking a confirmation link has none by definition,
    // and a reader clicking a reset link has one they cannot use. A gate in front
    // of any of them is a gate nobody can ever pass.
    layout('routes/_auth-shell.tsx', { id: '_auth_shell' }, [
      route('/sign-up', 'routes/sign-up.tsx'),
      route('/sign-in', 'routes/sign-in.tsx'),
      route('/verify-email', 'routes/verify-email.tsx'),
      route('/forgot-password', 'routes/forgot-password.tsx'),
      route('/reset-password', 'routes/reset-password.tsx'),
    ]),

    layout('routes/_public.tsx', { id: '_public' }, [
      // The front door (M199). One card: what this product does, then the two
      // doors. It is in `_public` and not in the app shell on purpose, and that
      // is the whole change: a stranger used to be handed the sidebar, the
      // language bar, the mode switch and the input card, and could operate none
      // of them. This layout has no navigation at all, so there is nothing on
      // screen here that refuses the reader looking at it.
      //
      // ITS LOADER SENDS A SIGNED-IN READER TO `/`. It refuses nobody: it
      // answers a question the reader has already finished, exactly as
      // `/sign-in` and `/sign-up` do.
      route('/welcome', 'routes/welcome.tsx'),

      // The three legal documents, all under `/legal/` rather than at the root.
      // One prefix keeps them together in a sitemap, in a footer and in a link
      // somebody pastes into a support thread, and it leaves the root namespace
      // to the product. `/terms` and `/privacy` used to sit at the root carrying
      // the ts-factory-stack boilerplate, which described accounts, payment
      // processors and profile data this product does not have; nothing links to
      // the old paths, so they are gone rather than redirected.
      route('/legal/imprint', 'routes/legal/imprint.tsx'),
      route('/legal/privacy', 'routes/legal/privacy.tsx'),
      route('/legal/terms', 'routes/legal/terms.tsx'),

      // The public browse section (M200): answered questions anyone may read,
      // signed in or not. It is in `_public` rather than in the app shell for the
      // reason `/welcome` is: the shell's sidebar offers lists, favourites and
      // history, every one of them a dead end for a stranger. The two doors sit
      // in the page's own body instead.
      //
      // ABOVE THE CATCH-ALL, because `route('*')` below matches everything and a
      // route registered after it never runs.
      //
      // `:id` HERE IS `explanations.id`, a different id space from the private
      // `/explanations/:id`, which addresses the reader's own ask log. The file
      // names differ by the `browse.` prefix on purpose.
      route('/browse/explanations', 'routes/browse.explanations.tsx'),
      route('/browse/explanations/:id', 'routes/browse.explanations.$id.tsx'),

      // Catch-all: unmatched URLs get 404 inside the layout
      route('*', 'routes/$.tsx'),
    ]),

    // =============================================================================
    // Superadmin Routes (operator screens, no organization anywhere)
    // =============================================================================
    // A TOP-LEVEL LAYOUT SINCE M189. It used to nest under `_auth.tsx`, which
    // demanded a linked `users` row on top of the account session; that file and
    // the whole org surface below it are gone, so `_super.tsx` now carries the
    // account resolution and the superadmin check itself.
    layout('routes/_super.tsx', { id: '_super' }, [
      // `/super` is a hop, not a screen. Three screens live here now, and a bare
      // `/super` redirects to `/super/llm` rather than answering a 404.
      route('/super', 'routes/super/index-redirect.ts'),
      // The model configuration enrichment reads out of `app_settings`.
      route('/super/llm', 'routes/super/llm.tsx'),
      // The moderation queue for the public browse pages (M200): what readers
      // have reported, and what has been taken down. A hide is written against
      // the question's own cache key, so the ledger row itself is never touched.
      route('/super/explanations', 'routes/super/explanations.tsx'),
      // What the server believes the caller's IP is, for checking the
      // `TRUST_PROXY` hop count against a live reverse proxy.
      route('/super/whoami-ip', 'routes/super/whoami-ip.tsx'),
    ]),
  ]),
] satisfies RouteConfig;
