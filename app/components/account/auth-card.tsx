/**
 * The one sheet every account screen is drawn on, and the pieces that go on it.
 *
 * A SHEET OF THE NOTEBOOK, NOT A CARD. The rest of the app is ruled rows on a
 * white page, so these screens are too: a heading, the form between two ink
 * rules, and below them the other ways to go, one ruled row each. Nothing here
 * has a fill or a rounded frame except the controls themselves.
 *
 * SIX SCREENS, ONE SHAPE. Sign-up, choose a password, sign-in, forgot, reset and
 * the signed-out half of `/account`. Sharing the shape is what keeps the sixth
 * from quietly drifting a heading level or a gap away from the first five.
 *
 * NO STATE, NO DATA, NO COPY. These are layout components: every screen owns its
 * own `<Form>`, its own action and its own words. That is deliberate, and it is
 * why the file has no `useTranslation` call anywhere in it.
 */
import type { ReactNode } from 'react';
import { ArrowRight, Check, TriangleAlert } from 'lucide-react';

import { Link } from '#app/components/link';
import { H1, H2 } from '#app/components/typography';
import { Input } from '#app/components/ui/input';
import { Label } from '#app/components/ui/label';

/** Every control on these screens is at least 44px high, because they are used with a thumb. */
export const AUTH_BUTTON_CLASSES = 'min-h-11 w-full sm:w-auto sm:self-start';

export interface AuthSheetProps {
  /** The heading. */
  title: string;
  /**
   * Which heading element the title is.
   *
   * `h1` BY DEFAULT, because the five doors render under `PublicWrapper`, which
   * draws no page heading of its own. `/account` is the exception: its chrome
   * already renders the route title as the page's `h1`, so it passes `h2` and
   * the document keeps one top-level heading.
   */
  headingLevel?: 'h1' | 'h2';
  /** One or two sentences under the heading. Optional: a form that needs no explanation should carry none. */
  description?: string;
  /** What stands between the two rules. A screen that only reports an outcome has none. */
  children?: ReactNode;
  /** The other ways to go, as {@link AuthRowLink} rows. */
  footer?: ReactNode;
}

/** One size for the heading, whichever element it turns out to be. */
const HEADING_CLASSES = 'font-display text-2xl font-semibold tracking-tight';

export function AuthSheet({ title, headingLevel = 'h1', description, children, footer }: AuthSheetProps) {
  // THE VARIANTS ARE THE UNDECORATED ONES, not the defaults. `H1`'s default
  // carries `lg:text-5xl`, which `cn` cannot merge away with a base-breakpoint
  // size, and `H2`'s default draws a rule of its own.
  const heading =
    headingLevel === 'h1' ?
      <H1 variant="subtlePageHeader" className={HEADING_CLASSES}>{title}</H1>
    : <H2 variant="subSectionHeader" className={HEADING_CLASSES}>{title}</H2>;

  return (
    <div className="mx-auto w-full max-w-md">
      {heading}
      {description !== undefined && <p className="mt-2 text-muted-foreground">{description}</p>}
      {children !== undefined && (
        <div className="mt-6 flex flex-col gap-5 border-y border-brand-ink py-6">{children}</div>
      )}
      {footer !== undefined && (
        <nav className={children === undefined ? 'mt-6 border-t border-brand-ink' : undefined}>{footer}</nav>
      )}
    </div>
  );
}

export interface AuthRowLinkProps {
  to: string;
  label: string;
  /** One line under the label, for a way that needs a reason. */
  hint?: string;
}

/** One ruled row that leads to another screen. The whole row is the link. */
export function AuthRowLink({ to, label, hint }: AuthRowLinkProps) {
  return (
    <Link to={to} className="group flex min-h-14 items-center gap-4 border-b py-3">
      <span className="min-w-0 flex-1">
        <span className="block font-semibold underline-offset-4 group-hover:underline">{label}</span>
        {hint !== undefined && <span className="block text-sm text-muted-foreground">{hint}</span>}
      </span>
      <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
    </Link>
  );
}

export interface AuthFieldProps {
  /** The `id` and the `name`. One value for both, so a label can never point at a field the form does not send. */
  name: string;
  label: string;
  type: 'email' | 'password';
  autoComplete: string;
  /** One line under the field. The password rule lives here rather than in an error nobody reads first. */
  hint?: string;
  defaultValue?: string;
  /** Shown but not editable, for the address a link belongs to. A password manager stores it with the password. */
  readOnly?: boolean;
}

/**
 * One labelled field.
 *
 * `name` IS THE `id`. A label whose `htmlFor` names a field that is not
 * submitted is the accessibility bug this shape cannot express, and every
 * screen here has at least two password inputs on it at some point.
 */
export function AuthField({ name, label, type, autoComplete, hint, defaultValue, readOnly = false }: AuthFieldProps) {
  const hintId = `${name}-hint`;
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={name}>{label}</Label>
      <Input
        id={name}
        name={name}
        type={type}
        required
        autoComplete={autoComplete}
        defaultValue={defaultValue}
        readOnly={readOnly}
        aria-describedby={hint === undefined ? undefined : hintId}
        className="min-h-11 bg-background read-only:bg-muted"
      />
      {hint !== undefined && <p id={hintId} className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/**
 * The refusal line.
 *
 * `role="alert"` so a screen reader is told about it when it appears after a
 * submit, rather than only on the next deliberate read of the page. The icon
 * says "look here" to a reader who does not see the colour.
 */
export function AuthNotice({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="flex gap-3 rounded-lg border p-4 text-sm">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
      <span className="min-w-0 flex-1">{children}</span>
    </p>
  );
}

/** The other end of a submit: it worked. An `<output>`, so a screen reader says it without breaking in. */
export function AuthConfirmation({ children }: { children: ReactNode }) {
  return (
    <output className="flex gap-3 rounded-lg border p-4 text-sm">
      <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
      <span className="min-w-0 flex-1">{children}</span>
    </output>
  );
}
