import * as React from 'react';
import {
  BookOpen,
  CalendarCheck,
  ChevronRight,
  Download,
  GraduationCap,
  Languages,
  MessagesSquare,
  NotebookPen,
  ScrollText,
  Search,
  Settings,
  ShieldCheck,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { cn } from '#app/lib/utils';
import { Link } from '#app/components/link';
import { APP_NAME } from '#app/lib/app-name';
import { KenningMark } from '#app/components/kenning-mark';
import { LearningLangPill, LearningLangSwitcher } from '#app/components/learning-lang-switcher';
import { sectionOf, sectionPath, type SectionId } from '#app/components/practice/plan/sections';
import { useInstallPrompt } from '#app/hooks/use-install-prompt';
import { useMe } from '#app/hooks/use-me';
import { TABS, tabOf, type TabId } from '#app/lib/shell/contract';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
  SidebarSeparator,
  useSidebar,
} from '#app/components/ui/sidebar';

/**
 * Where a destination sits in the drawer and the sidebar.
 *
 *   `primary`  the three places, which are also the three tabs.
 *   `footer`   the things you set once (Settings, Account), below a rule.
 */
export type NavigationGroup = 'primary' | 'footer';

export type NavigationItem = {
  /**
   * A key into the `common` catalog under `app/locales`, not a word.
   * Every surface that renders a row resolves it through `t()`, so the three
   * navs and the header title are translated from one entry rather than four.
   */
  labelKey: string;
  to: string;
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>> | LucideIcon;
  group: NavigationGroup;
  /**
   * Present only for the destinations the mobile tab bar also carries, kept here
   * so the bar and the drawer can never drift into two labels for one place.
   */
  tab?: TabId;
  /**
   * Present only for the operator link. `visibleFooterNavigationItems` is the
   * one place this is read, so an ordinary reader and an anonymous visitor
   * never have the row in the DOM at all, not merely hidden with CSS.
   */
  requiresSuperadmin?: boolean;
};

/**
 * The whole map of the app, in one place. Three surfaces read it: the desktop
 * sidebar below, the mobile drawer in `app-wrapper.tsx`, and the mobile tab bar
 * in `bottom-nav.tsx`. A wording or href change lands in one entry and all
 * three move together.
 *
 * THREE PLACES: translate something, practise it, look back over it. The tabs and
 * their addresses are `TABS` of the shell contract. They are equal, with no raised
 * centre button. Settings is not a place, it is in the avatar menu and the footer.
 */
export const navigationItems: NavigationItem[] = [
  { labelKey: 'nav.translate', to: '/', icon: Search, group: 'primary', tab: 'translate' },
  { labelKey: 'nav.practice', to: '/practice', icon: GraduationCap, group: 'primary', tab: 'practice' },
  { labelKey: 'nav.notebook', to: '/history', icon: NotebookPen, group: 'primary', tab: 'notebook' },
  { labelKey: 'nav.settings', to: '/settings', icon: Settings, group: 'footer' },
  { labelKey: 'nav.account', to: '/account', icon: UserRound, group: 'footer' },
  // Sources is a licence obligation the reader consults once, not a place they
  // go every day.
  { labelKey: 'nav.attribution', to: '/attribution', icon: ScrollText, group: 'footer' },
  // The operator link, last in the catalog and last in the footer group.
  // `/super` itself is a redirect to `/super/courses` (`routes/super/index-redirect.ts`),
  // never a 404, and `superadminMiddleware` re-checks the flag on every
  // request this link can lead to.
  { labelKey: 'nav.admin', to: '/super', icon: ShieldCheck, group: 'footer', requiresSuperadmin: true },
];

export type PracticeSubItem = {
  id: SectionId;
  /** With its namespace, because the navigation reads `common` by itself. */
  labelKey: string;
  to: string;
  icon: LucideIcon;
};

/**
 * The four parts of Practice. The sidebar and the drawer nest them under the place, and the bar on the page itself
 * (`practice/plan/section-bar.tsx`) reads them too, so all three show one name and one icon for one part.
 */
export const practiceSubItems: readonly PracticeSubItem[] = [
  { id: 'today', labelKey: 'practice:section.today', to: sectionPath('today'), icon: CalendarCheck },
  { id: 'grammar', labelKey: 'practice:section.grammar', to: sectionPath('grammar'), icon: BookOpen },
  { id: 'vocabulary', labelKey: 'practice:section.vocabulary', to: sectionPath('vocabulary'), icon: Languages },
  { id: 'talk', labelKey: 'practice:section.talk', to: sectionPath('talk'), icon: MessagesSquare },
];

/**
 * A navigation row that runs something instead of going somewhere. It is the
 * catalog entry minus the parts only an href has: no `to`, so
 * `activeNavigationHref` and the tab bar cannot see it and nothing needs a new
 * branch to skip it.
 */
export type NavigationAction = Pick<NavigationItem, 'labelKey' | 'icon'>;

/**
 * Installing the app, as the one entry every surface that offers it reads.
 *
 * It is HERE, beside the destinations, because this file is the single place a
 * navigation label and icon are named (DESIGN.md section 6). It is not a member
 * of `navigationItems` because it has no href: it opens the browser's install
 * dialog on the screen the reader is already on.
 *
 * The label is `settings.installTitle`, the sentence the settings card already
 * uses. One phrasing per idea (DESIGN.md section 9 rule 7): a second wording
 * for the same action would be two names for one thing.
 *
 * WHO RENDERS IT, AND WHEN. Only the sidebar and the mobile drawer, and only
 * while `useInstallPrompt` answers `ready`, which cannot happen before mount or
 * on a browser that has no install to offer. The row is therefore absent rather
 * than disabled, and a reader never meets a control that does nothing.
 */
export const installNavigationAction = {
  labelKey: 'settings.installTitle',
  icon: Download,
} satisfies NavigationAction;

/** The three places, in tab order: the top block of the drawer and the sidebar, and the whole tab bar. */
export const primaryNavigationItems: NavigationItem[] = navigationItems.filter((item) => item.group === 'primary');

/** The separated group at the bottom of the drawer and the sidebar. */
export const footerNavigationItems: NavigationItem[] = navigationItems.filter((item) => item.group === 'footer');

/**
 * The footer group as a reader with `isSuperadmin` should actually see it.
 *
 * A row marked `requiresSuperadmin` is DROPPED, not merely hidden, for
 * anybody else: an anonymous visitor and a signed-in reader who is not a
 * superadmin both pass `isSuperadmin: false` here and get no such element in
 * the DOM. Both the sidebar and the mobile drawer read this instead of
 * `footerNavigationItems` directly, so the two surfaces cannot drift.
 *
 * @param isSuperadmin - what `GET /api/me` says, itself a display
 *   convenience: `superadminMiddleware` is what actually gates `/super/*`.
 */
export function visibleFooterNavigationItems(isSuperadmin: boolean): NavigationItem[] {
  return footerNavigationItems.filter((item) => !item.requiresSuperadmin || isSuperadmin);
}

/** The address of the tab that owns the URL (`tabOf` of the shell contract), or `null` when no tab does. */
export function activeTabHref(pathname: string): string | null {
  const active = tabOf(pathname);
  return TABS.find((tab) => tab.id === active)?.to ?? null;
}

/**
 * Which row of the sidebar and the drawer the current URL belongs to.
 *
 * The longest matching href wins, so a future `/settings/theme` highlights that
 * row rather than both it and `/settings`. A screen with no row of its own, such
 * as `/saved` or `/notes`, lights the row of its tab.
 *
 * `/` matches only itself: every path starts with a slash.
 *
 * Pure and exported, so the sidebar, the drawer and a unit test share one rule.
 *
 * @param pathname - the current `location.pathname`.
 * @returns the winning item's `to`, or `null` when the URL is outside the catalog.
 */
export function activeNavigationHref(pathname: string): string | null {
  const own = navigationItems.reduce<string | null>((best, item) => {
    const isMatch = item.to === '/' ? pathname === '/' : pathname === item.to || pathname.startsWith(item.to + '/');
    if (!isMatch) return best;
    return best === null || item.to.length > best.length ? item.to : best;
  }, null);
  return own ?? activeTabHref(pathname);
}

function isAtOrUnder(pathname: string, root: string): boolean {
  return pathname === root || pathname.startsWith(`${root}/`);
}

/** The part that a session practises. It asks in the order of `sessionRequest`, which reads the same address. */
function sectionOfSession(search: URLSearchParams): SectionId {
  if (search.has('week')) return 'today';
  if (search.get('unit')) return 'grammar';
  return search.has('topic') || search.get('vocab') === '1' ? 'vocabulary' : 'today';
}

/**
 * The part of Practice that a URL belongs to, for the nested rows of the sidebar and the drawer.
 *
 * @param search - the current `location.search`, with or without its question mark.
 * @returns `null` outside of Practice.
 */
export function activePracticeSection(pathname: string, search: string): SectionId | null {
  if (!isAtOrUnder(pathname, '/practice')) return null;
  if (isAtOrUnder(pathname, '/practice/course')) return 'grammar';
  if (['/practice/talk', '/practice/own', '/practice/shared'].some((root) => isAtOrUnder(pathname, root))) return 'talk';
  const params = new URLSearchParams(search);
  return pathname === '/practice/session' ? sectionOfSession(params) : sectionOf(params);
}

/**
 * The brand mark, with the wordmark beside it while the rail is expanded.
 *
 * The mark itself is `KenningMark`, the same drawing the favicon and the
 * installed app icon carry. Both rails show it: it stood in as a letter in an
 * ochre square until the real mark existed, and a collapsed rail with no mark
 * reads as empty chrome.
 */
function Logo() {
  const { state } = useSidebar();
  const isCollapsed = state === 'collapsed';

  return (
    <Link
      to="/"
      className={cn(
        'flex items-center gap-3 px-4 transition-all duration-200 ease-in-out hover:opacity-80 pointer-coarse:min-h-11',
        // The collapsed rail is `--sidebar-width-icon` (3rem) minus the
        // header's own padding, which leaves exactly the 2rem the mark
        // occupies. Any leftover padding or gap here squeezes it, so both
        // collapse to zero and the mark centers.
        isCollapsed && 'justify-center gap-0 px-0 pointer-coarse:min-w-11',
      )}
    >
      <KenningMark className="size-8 shrink-0" />
      {!isCollapsed && (
        <span className="font-display text-lg font-semibold text-sidebar-foreground">{APP_NAME}</span>
      )}
    </Link>
  );
}

/**
 * A tablet shows this sidebar too, and there a finger needs 44 px. The collapsed rail is 47 px wide inside its
 * border, so its groups give up their side padding for it.
 */
const TOUCH_ROW =
  'pointer-coarse:h-11 pointer-coarse:group-data-[collapsible=icon]:size-11! pointer-coarse:group-data-[collapsible=icon]:p-3.5!';
const TOUCH_GROUP = 'pointer-coarse:group-data-[collapsible=icon]:px-px';

/** The active row is a card on the paper of the sidebar. A ring, and no border, so its icon stays in the middle of the rail. */
const ROW = cn(
  TOUCH_ROW,
  'h-9 data-[active=true]:font-semibold data-[active=true]:shadow-xs data-[active=true]:ring-1 data-[active=true]:ring-sidebar-border data-[active=true]:focus-visible:ring-2 data-[active=true]:focus-visible:ring-sidebar-ring',
);

/** What is learned now, under the name of the app. The collapsed rail has room for its code only. */
function LearningNow() {
  const { state } = useSidebar();
  if (state === 'collapsed') {
    return (
      <div className="flex shrink-0 justify-center pt-3">
        <LearningLangPill isRail />
      </div>
    );
  }
  return (
    <div className="shrink-0 overflow-hidden p-2 pt-3">
      <LearningLangSwitcher />
    </div>
  );
}

/** One sidebar row, shared by the primary group and the footer group. */
function NavigationRow({ item, isActive }: { item: NavigationItem; isActive: boolean }) {
  const { t } = useTranslation();

  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={isActive} className={ROW}>
        <Link to={item.to}>
          <item.icon />
          <span>{t(item.labelKey)}</span>
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

/** A nested row. The open part wears the colour of the learned language, as the bar on the page does. */
const SUB_ROW = cn(
  'h-8 text-muted-foreground pointer-coarse:h-11 [&>svg]:text-current',
  'data-[active=true]:bg-target-subtle data-[active=true]:font-semibold data-[active=true]:text-target data-[active=true]:ring-1 data-[active=true]:ring-target-border data-[active=true]:focus-visible:ring-2 data-[active=true]:focus-visible:ring-sidebar-ring',
);

/**
 * Practice with its four parts under it, open until somebody closes it.
 *
 * ONE ROW IS LIT. While the parts are on screen the open one is, and Practice itself is only a little bolder. Closed,
 * or in the collapsed rail, nobody sees the parts, and Practice is lit like every other place.
 */
function PracticeRows({ item }: { item: NavigationItem }) {
  const { t } = useTranslation();
  const { state } = useSidebar();
  const { pathname, search } = useLocation();
  const [isOpen, setIsOpen] = React.useState(true);
  const partsId = React.useId();
  const section = activePracticeSection(pathname, search);
  const showsParts = isOpen && state === 'expanded';

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        isActive={section !== null && !showsParts}
        className={cn(
          ROW,
          'pointer-coarse:group-has-data-[sidebar=menu-action]/menu-item:pr-11',
          section !== null && 'font-medium',
        )}
      >
        <Link to={item.to}>
          <item.icon />
          <span>{t(item.labelKey)}</span>
        </Link>
      </SidebarMenuButton>
      <SidebarMenuAction
        type="button"
        aria-label={t('practice:section.label')}
        aria-expanded={isOpen}
        aria-controls={isOpen ? partsId : undefined}
        onClick={() => setIsOpen(!isOpen)}
        className="w-7 peer-data-[size=default]/menu-button:top-1 pointer-coarse:right-0 pointer-coarse:w-11 pointer-coarse:peer-data-[size=default]/menu-button:top-0"
      >
        <ChevronRight
          aria-hidden="true"
          className={cn('transition-transform motion-reduce:transition-none', isOpen && 'rotate-90')}
        />
      </SidebarMenuAction>
      {isOpen && (
        <SidebarMenuSub id={partsId}>
          {practiceSubItems.map(({ id, labelKey, to, icon: Icon }) => (
            <SidebarMenuSubItem key={id}>
              <SidebarMenuSubButton asChild isActive={id === section} className={SUB_ROW}>
                <Link to={to} aria-current={id === section ? 'page' : undefined}>
                  <Icon aria-hidden="true" />
                  <span>{t(labelKey)}</span>
                </Link>
              </SidebarMenuSubButton>
            </SidebarMenuSubItem>
          ))}
        </SidebarMenuSub>
      )}
    </SidebarMenuItem>
  );
}

/**
 * The install row, in the footer group beside the other things you do once.
 *
 * It renders NOTHING until the browser has handed the page a real install
 * event. The server render and the first client render are both empty, so this
 * cannot ship as a dead row: by the time it is in the DOM, clicking it opens
 * the browser's install dialog.
 */
function InstallRow() {
  const { t } = useTranslation();
  const offer = useInstallPrompt();

  if (offer.kind !== 'ready') return null;

  return (
    <SidebarMenuItem>
      <SidebarMenuButton onClick={offer.install} className={ROW}>
        <installNavigationAction.icon />
        <span>{t(installNavigationAction.labelKey)}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

/** Whether to offer the operator link. False until the server has said otherwise. */
export function useIsSuperadmin(): boolean {
  const me = useMe();
  return me.status === 'known' && (me.user?.isAdmin ?? false);
}

export function AppSidebar(props: React.ComponentProps<typeof Sidebar>) {
  const { t } = useTranslation();
  const location = useLocation();
  const activeHref = activeNavigationHref(location.pathname);
  const footerItems = visibleFooterNavigationItems(useIsSuperadmin());
  // A PRESENCE CHECK, NEVER A CREDENTIAL. It says which rows are worth offering;
  // `authMiddleware` is what refuses anybody. It is the EFFECTIVE id, so a reader
  // who is still signed in keeps the rows while offline.

  return (
    <Sidebar collapsible="icon" {...props}>
      {/* The same brand-tinted hairline the app header closes with. At md and
          up the two rules sit at the same height and meet in the middle of the
          screen, so an untinted one here would show as a colour break. */}
      <SidebarHeader className="h-16 border-b border-brand-ink/20 px-0">
        <div className="flex h-full items-center group-data-[collapsible=icon]:justify-center">
          <Logo />
        </div>
      </SidebarHeader>
      <LearningNow />
      <SidebarContent>
        <SidebarGroup className={TOUCH_GROUP}>
          <SidebarGroupLabel>{t('nav.groupLabel')}</SidebarGroupLabel>
          <SidebarMenu>
            {primaryNavigationItems.map((item) =>
              item.tab === 'practice' ?
                <PracticeRows key={item.to} item={item} />
              : <NavigationRow key={item.to} item={item} isActive={activeHref === item.to} />,
            )}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      {/* Settings and Account are things you set once, not places you go every
          day, so they sit below a rule rather than as two more equal rows. */}
      <SidebarFooter className={TOUCH_GROUP}>
        <SidebarSeparator className="mx-0" />
        <SidebarMenu>
          {footerItems.map((item) => (
            <NavigationRow key={item.to} item={item} isActive={activeHref === item.to} />
          ))}
          <InstallRow />
        </SidebarMenu>
      </SidebarFooter>
      {/* It lies over 8 px of every row. A finger has the button in the header for it. */}
      <SidebarRail className="pointer-coarse:pointer-events-none" />
    </Sidebar>
  );
}
