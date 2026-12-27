import type { Route } from './+types/_super';
import { Outlet, useMatches } from 'react-router';
import { authMiddleware, requireSuperadmin, superadminMiddleware } from '#app/middleware/auth';
import AppWrapper from '#app/components/app-wrapper';
import { Link } from '#app/components/link';
import { countQueue, type QueueCounts } from '#app/models/shared-courses.server';
import { getRawDb } from '#drizzle/db';
import { z } from 'zod';

/**
 * The operator screens under `/super/`, and the only place `is_superadmin` is
 * read by a screen.
 *
 * TWO MIDDLEWARES, IN THIS ORDER. `authMiddleware` resolves the session and
 * puts the account in context; `superadminMiddleware` reads that account and
 * refuses anyone whose `is_superadmin` is false. The second cannot stand alone,
 * because with no account in context it would refuse every caller.
 *
 * IT IS `authMiddleware`, NOT `authMiddleware`. This layout nested under
 * `routes/_auth.tsx` until M189 (ADR-0010), which also demanded a linked
 * `users` row. That table and that middleware are gone: superadmin is a flag on
 * the account itself, so the account session is the whole prerequisite.
 */
export const middleware = [authMiddleware, superadminMiddleware];

/** Route `handle` values are untyped by React Router; decode before reading. */
const baseHandleSchema = z
  .object({ title: z.string().optional(), backTo: z.string().optional() })
  .catch({});


export async function loader({ request }: Route.LoaderArgs) {
  await requireSuperadmin(request);
  return countQueue(getRawDb());
}

/** The label of the queue, with what waits in it. English inline, like every `/super/` screen. */
function queueLabel({ waiting, openReports }: QueueCounts): string {
  const reports = openReports === 1 ? '1 open report' : `${openReports} open reports`;
  return `Shared courses (${waiting} waiting, ${reports})`;
}

export default function SuperadminLayout({ loaderData }: Route.ComponentProps) {
  const matches = useMatches();
  const handle = baseHandleSchema.parse(matches[matches.length - 1]?.handle);

  return (
    <AppWrapper title={handle.title} backTo={handle.backTo}>
      <nav aria-label="Owner" className="mx-auto flex w-full max-w-3xl flex-wrap gap-x-5 px-4 text-sm">
        {[
          { to: '/super/courses', label: queueLabel(loaderData) },
          { to: '/super/llm', label: 'Language model' },
          { to: '/super/explanations', label: 'Explanations' },
          { to: '/super/whoami-ip', label: 'Client address' },
        ].map(({ to, label }) => (
          <Link key={to} to={to} className="inline-flex min-h-11 items-center underline underline-offset-4 hover:no-underline">
            {label}
          </Link>
        ))}
      </nav>
      <Outlet />
    </AppWrapper>
  );
}
