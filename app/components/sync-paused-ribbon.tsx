/**
 * One row at the top of the app shell: sync is paused, and here is the way out.
 *
 * It is the sibling of `UpdateRibbon` and copies its idiom on purpose: an
 * `output` (the semantic element for a live result, so no redundant role), a
 * full-width row IN FLOW above the header so it reserves its own space, a bottom
 * hairline, square corners, no left accent border, no animation, no dismiss
 * control, and nothing here ever moves focus. The icon carries meaning beside
 * the sentence and is `aria-hidden`; the tint is decoration on top of both
 * (DESIGN.md section 2).
 *
 * ONE STATE, decided by `resolvePausedRibbon`: the session has ended. One sentence
 * says so and where new words go, and a link leads to the sign-in and back to the
 * screen the reader is on. Online only: offline there is no sign-in to do. On a
 * phone the link goes under the sentence, so that nothing of it is cut off.
 *
 * THERE IS NO DISMISS CONTROL, on purpose. Signing in clears the pause, and the
 * row goes away by itself.
 */
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import { CloudOff } from 'lucide-react';

import { Link } from '#app/components/link';
import { buttonVariants } from '#app/components/ui/button';
import { useIsOffline } from '#app/hooks/use-is-offline';
import { useSignedInHint } from '#app/hooks/use-signed-in-hint';
import { resolvePausedRibbon, signInHref, type PausedRibbonState } from '#app/lib/sync/paused-ribbon-state';
import { cn } from '#app/lib/utils';

/** The row's classes, the same as the update ribbon's. */
export const RIBBON_CLASSES =
  'flex min-h-10 w-full shrink-0 items-center gap-2 border-b border-brand-ink/20 bg-primary/10 px-4 text-sm';

export interface SyncPausedRibbonViewProps {
  state: PausedRibbonState;
  /** The `/sign-in?next=` link the expired state offers. */
  signInHref: string;
}

/** What the ribbon draws for a fixed state. It reads no hook but `useTranslation`, so a test can drive it. */
export function SyncPausedRibbonView({ state, signInHref: signInTo }: SyncPausedRibbonViewProps) {
  const { t } = useTranslation();
  if (state.kind === 'none') return null;
  return (
    <output className={cn(RIBBON_CLASSES, 'flex-wrap py-1.5')}>
      <CloudOff className="h-4 w-4 shrink-0 text-brand-ink" aria-hidden="true" />
      <span className="min-w-0 flex-1 basis-60">{t('sync.pausedExpired')}</span>
      <Link to={signInTo} className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'h-11 shrink-0 sm:h-7')}>
        {t('sync.pausedExpiredAction')}
      </Link>
    </output>
  );
}

/** The ribbon wired to the hint, the connectivity flag and the location. */
export function SyncPausedRibbon() {
  const hint = useSignedInHint();
  const isOnline = !useIsOffline();
  const { pathname, search } = useLocation();
  return (
    <SyncPausedRibbonView state={resolvePausedRibbon({ hint, isOnline })} signInHref={signInHref({ pathname, search })} />
  );
}
