import { Fragment, type RefObject } from 'react';
import { useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';

import { KenningMark } from '#app/components/kenning-mark';
import { LearningLangSwitcher } from '#app/components/learning-lang-switcher';
import { Link } from '#app/components/link';
import { useInstallPrompt } from '#app/hooks/use-install-prompt';
import { APP_NAME } from '#app/lib/app-name';
import type { SectionId } from '#app/components/practice/plan/sections';
import { cn } from '#app/lib/utils';
import {
  activeNavigationHref,
  activePracticeSection,
  installNavigationAction,
  practiceSubItems,
  primaryNavigationItems,
  useIsSuperadmin,
  visibleFooterNavigationItems,
  type NavigationItem,
} from './app-sidebar';
import { Separator } from './ui/separator';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from './ui/sheet';

/** One drawer row's classes. Active rows carry the brand the same way the sidebar's do. */
function drawerItemClasses(isActive: boolean): string {
  return cn(
    'flex min-h-11 items-center gap-3 rounded-lg border px-3 text-sm outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 [&_svg]:size-4.5 [&_svg]:shrink-0',
    isActive ?
      'bg-card font-semibold text-foreground shadow-xs'
    : 'border-transparent font-medium text-foreground hover:bg-card [&_svg]:text-muted-foreground',
  );
}

/** One drawer destination, the drawer's counterpart to the sidebar's row. */
function DrawerRow({
  item,
  isActive,
  onNavigate,
}: {
  item: NavigationItem;
  isActive: boolean;
  onNavigate: () => void;
}) {
  const { t } = useTranslation();

  return (
    <Link
      to={item.to}
      onClick={onNavigate}
      aria-current={isActive ? 'page' : undefined}
      className={drawerItemClasses(isActive)}
    >
      <item.icon aria-hidden="true" />
      <span>{t(item.labelKey)}</span>
    </Link>
  );
}

/** The four parts of Practice, always open here: the drawer has the room, and one tap less leads to each of them. */
function PracticeDrawerRows({ section, onNavigate }: { section: SectionId | null; onNavigate: () => void }) {
  const { t } = useTranslation();

  return (
    <ul className="ml-5 flex flex-col gap-1 border-l pl-2">
      {practiceSubItems.map(({ id, labelKey, to, icon: Icon }) => (
        <li key={id}>
          <Link
            to={to}
            onClick={onNavigate}
            aria-current={id === section ? 'page' : undefined}
            className={cn(
              drawerItemClasses(false),
              id === section && 'border-target-border bg-target-subtle font-semibold text-target hover:bg-target-subtle [&_svg]:text-target',
            )}
          >
            <Icon aria-hidden="true" />
            <span>{t(labelKey)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * The install row in the drawer, the mobile counterpart of the sidebar's.
 *
 * It shares `useInstallPrompt` with the sidebar row and the settings card, and
 * like them it is absent, never disabled, until the browser has actually
 * offered an install. A button is used rather than a link because there is no
 * destination: the browser's own dialog opens over the current screen.
 *
 * @param onNavigate - closes the drawer, as with every other row in it.
 */
function InstallDrawerRow({ onNavigate }: { onNavigate: () => void }) {
  const { t } = useTranslation();
  const offer = useInstallPrompt();

  if (offer.kind !== 'ready') return null;

  return (
    <button
      type="button"
      onClick={() => {
        onNavigate();
        offer.install();
      }}
      className={cn(drawerItemClasses(false), 'w-full bg-transparent text-left')}
    >
      <installNavigationAction.icon aria-hidden="true" />
      <span>{t(installNavigationAction.labelKey)}</span>
    </button>
  );
}

export interface NavDrawerSheetProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** The button in the header. The keyboard goes back to it. */
  opener: RefObject<HTMLButtonElement | null>;
}

/** The content of the mobile drawer. `NavDrawer` in `app-wrapper.tsx` has its button and says what the drawer is. */
export function NavDrawerSheet({ isOpen, onOpenChange, opener }: NavDrawerSheetProps) {
  const { t } = useTranslation();
  const location = useLocation();
  const close = (): void => onOpenChange(false);
  const activeHref = activeNavigationHref(location.pathname);
  const section = activePracticeSection(location.pathname, location.search);
  // Same source and same convenience-not-a-gate reasoning as `AppSidebar`.
  const footerItems = visibleFooterNavigationItems(useIsSuperadmin());

  return (
    <Sheet open={isOpen} onOpenChange={onOpenChange}>
      <SheetContent
        side="left"
        className="w-72 gap-0 overflow-y-auto p-0 md:hidden"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          opener.current?.focus();
        }}
      >
        {/* The mark and the name as the sidebar shows them, and the rule at the height of the one in the header. */}
        <SheetHeader className="h-14 justify-center border-b border-brand-ink/20 px-4 py-0">
          <SheetTitle className="flex items-center gap-3 font-display text-lg">
            <span aria-hidden="true">
              <KenningMark className="size-7" />
            </span>
            {APP_NAME}
          </SheetTitle>
          <SheetDescription className="sr-only">{t('nav.drawerDescription')}</SheetDescription>
        </SheetHeader>
        <div className="p-2 pb-0">
          <LearningLangSwitcher />
        </div>
        <nav aria-label={t('nav.groupLabel')} className="flex flex-col gap-1 p-2">
          {/* The open part of Practice is the lit row, so Practice itself stays calm. */}
          {primaryNavigationItems.map((item) => (
            <Fragment key={item.to}>
              <DrawerRow
                item={item}
                isActive={activeHref === item.to && item.tab !== 'practice'}
                onNavigate={close}
              />
              {item.tab === 'practice' && <PracticeDrawerRows section={section} onNavigate={close} />}
            </Fragment>
          ))}
          {/* The same rule the sidebar draws: the things you set once are under it. */}
          <Separator className="my-2" />
          {footerItems.map((item) => (
            <DrawerRow key={item.to} item={item} isActive={activeHref === item.to} onNavigate={close} />
          ))}
          <InstallDrawerRow onNavigate={close} />
        </nav>
      </SheetContent>
    </Sheet>
  );
}
