import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import { Link } from '#app/components/link';
import { hasTabBar } from '#app/lib/shell/contract';
import { cn } from '#app/lib/utils';
import { activeTabHref, primaryNavigationItems, type NavigationItem } from './app-sidebar';

/**
 * One tab: icon over label. The active state carries the brand in three places,
 * a top rule, a faint wash and the text colour, so it never depends on hue alone.
 */
function FlatTab({ tab, isActive }: { tab: NavigationItem; isActive: boolean }) {
  const { t } = useTranslation();

  return (
    <Link
      to={tab.to}
      aria-current={isActive ? 'page' : undefined}
      className={cn(
        'relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 text-xs font-medium outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50',
        isActive ?
          'bg-primary/5 text-brand-ink after:absolute after:inset-x-5 after:top-0 after:h-0.5 after:rounded-full after:bg-brand-ink after:content-[""]'
        : 'text-muted-foreground hover:text-foreground',
      )}
    >
      <tab.icon className="h-5 w-5" aria-hidden="true" />
      <span className="max-w-full truncate">{t(tab.labelKey)}</span>
    </Link>
  );
}

/**
 * The mobile tab bar: the three places, Translate, Practice and Notebook. Every
 * other destination is in the navigation drawer (`app-wrapper.tsx`), which shows
 * the same complete map the desktop sidebar does. Hidden at md and up, where the
 * sidebar takes over.
 *
 * EVERYBODY SEES IT, with or without an account: the three places work on what is
 * on the device. A session and a talk are full pages, and there the bar is gone
 * (`hasTabBar`).
 *
 * THE BAR NAMES NO DESTINATION OF ITS OWN. The entries come from the shared
 * catalog, so it cannot disagree with the drawer about a label or an address.
 * `truncate` on the label cuts an over-long word instead of pushing a neighbour
 * out of the row.
 *
 * The `h-14` content height plus the `env(safe-area-inset-bottom)` padding is a
 * contract: `AppWrapper` reserves matching bottom padding on the same condition,
 * so page content is never hidden behind the bar.
 */
export function BottomNav() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  if (!hasTabBar(pathname)) return null;
  const activeHref = activeTabHref(pathname);

  return (
    <nav
      aria-label={t('nav.bottomBarLabel')}
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <div className="flex h-14 items-stretch">
        {primaryNavigationItems.map((tab) => (
          <FlatTab key={tab.to} tab={tab} isActive={tab.to === activeHref} />
        ))}
      </div>
    </nav>
  );
}
