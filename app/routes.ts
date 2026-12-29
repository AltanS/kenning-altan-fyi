import { type RouteConfig, route, layout, index } from '@react-router/dev/routes';

import { ENDED_ROUTES } from './lib/ended-routes';
import { APP_REDIRECTS } from './lib/shell/contract';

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
  // DB admin endpoints (superadmin only)
  route('/api/v1/admin/db/check', 'routes/api.v1.admin.db.check.ts'),
  route('/api/v1/admin/db/pool', 'routes/api.v1.admin.db.pool.ts'),
  route('/api/v1/admin/db/tables', 'routes/api.v1.admin.db.tables.ts'),
  route('/api/v1/admin/db/describe/:table', 'routes/api.v1.admin.db.describe.$table.ts'),
  route('/api/v1/admin/db/query', 'routes/api.v1.admin.db.query.ts'),

  // =============================================================================
  // The synced personal document (M191)
  // =============================================================================
  // THE OLD FORMAT, AND STILL IN USE. The new app reads it to bring the words of an old build over, and a tab
  // that still runs that build writes its last changes here. The rows of version 2 are below.
  route('/api/v1/sync/blob', 'routes/api.v1.sync.blob.ts'),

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
  route('/api/v2/sync/push', 'routes/api.v2.sync.push.ts'),
  route('/api/v2/sync/pull', 'routes/api.v2.sync.pull.ts'),
  route('/api/v2/sync/carry-over', 'routes/api.v2.sync.carry-over.ts'),
  route('/api/v2/headwords/languages', 'routes/api.v2.headwords.languages.ts'),

  // =============================================================================
  // Courses that learners share
  // =============================================================================
  // Reading and reporting need no account, and the two reads are the same bytes
  // for everybody. The other three run the checks of the sync endpoints above.
  route('/api/v2/courses', 'routes/api.v2.courses.ts'),
  route('/api/v2/courses/mine', 'routes/api.v2.courses.mine.ts'),
  route('/api/v2/courses/share', 'routes/api.v2.courses.share.ts'),
  route('/api/v2/courses/:id', 'routes/api.v2.courses.$id.ts'),
  route('/api/v2/courses/:id/report', 'routes/api.v2.courses.$id.report.ts'),
  route('/api/v2/courses/:id/take-back', 'routes/api.v2.courses.$id.take-back.ts'),

  // =============================================================================
  // What has ended
  // =============================================================================
  // One file answers them all. The id is the name the route had in the old build.
  ...ENDED_ROUTES.map(({ id, path }) => route(path, 'routes/api.ended.ts', { id })),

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
    route('/grammar', 'routes/grammar.tsx'),
    route('/vocabulary', 'routes/vocabulary.tsx'),
    route('/vocabulary/:topic', 'routes/vocabulary.$topic.tsx'),
    route('/talk', 'routes/talk.tsx'),
    route('/practice/session', 'routes/practice.session.tsx'),
    route('/practice/course', 'routes/practice.course.tsx'),
    route('/practice/course/:unitId', 'routes/practice.course.$unitId.tsx'),
    route('/practice/talk/free', 'routes/practice.talk.free.tsx'),
    route('/practice/talk/:sceneId', 'routes/practice.talk.$sceneId.tsx'),
    route('/practice/own/new', 'routes/practice.own.new.tsx'),
    route('/practice/own/:id', 'routes/practice.own.$id.tsx'),
    route('/practice/own/:id/dialogue', 'routes/practice.own.$id.dialogue.tsx'),
    route('/practice/own/:id/:part', 'routes/practice.own.$id.$part.tsx'),
    route('/practice/shared', 'routes/practice.shared.tsx'),
    route('/practice/shared/mine', 'routes/practice.shared.mine.tsx'),
    route('/practice/shared/:id', 'routes/practice.shared.$id.tsx'),
    route('/saved', 'routes/saved.tsx'),
    route('/notes', 'routes/notes.tsx'),
    route('/notes/:id', 'routes/notes.$id.tsx'),
    route('/settings', 'routes/settings.tsx'),
    // Where OpenRouter sends the reader back to (app/lib/ai/model/sign-in.ts).
    route('/settings/connect', 'routes/settings.connect.tsx'),
    route('/check', 'routes/check.tsx'),
    // Where the service worker sends a server page that it could not reach.
    route('/offline', 'routes/offline.tsx'),

    // Every old app path. One file answers them all, so each needs an id.
    ...Object.keys(APP_REDIRECTS).map((path) => route(path, 'routes/redirects.tsx', { id: `redirect ${path}` })),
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
      // Connected AI agents, Personal Access Tokens, and metadata-only MCP activity.
      route('/account/access', 'routes/account.access.tsx'),
      // Attribution is a licence obligation, so it has to be readable by anybody
      // who can see the data, and that is everybody now.
      route('/attribution', 'routes/attribution.tsx'),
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
      route('/oauth/authorize', 'routes/oauth.authorize.tsx'),
    ]),

    layout('routes/_public.tsx', { id: '_public' }, [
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

      // Questions and answers that were public. Both addresses say 410 now. Above
      // the catch-all, which would answer 404.
      route('/browse/explanations/:id?', 'routes/browse.explanations.tsx'),

      // Catch-all: unmatched URLs get 404 inside the layout
      route('*', 'routes/$.tsx'),
    ]),

    // =============================================================================
    // Superadmin Routes (operator screens)
    // =============================================================================
    // The layout resolves the account and asks for the superadmin flag.
    layout('routes/_super.tsx', { id: '_super' }, [
      // `/super` is a hop, not a screen: it redirects to `/super/courses`.
      route('/super', 'routes/super/index-redirect.ts'),
      // The courses that wait for a yes, and what people reported. Both files ask
      // for the superadmin once more, on their own.
      route('/super/courses', 'routes/super/courses.tsx'),
      route('/super/courses/:id', 'routes/super/courses.$id.tsx'),
      // What the server believes the caller's IP is, for checking the
      // `TRUST_PROXY` hop count against a live reverse proxy.
      route('/super/whoami-ip', 'routes/super/whoami-ip.tsx'),
    ]),
  ]),
] satisfies RouteConfig;
