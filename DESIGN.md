# kenning.altan.fyi Design Language

This product uses the **Ink & Saffron** design system (chosen by the operator on
2026-12-28): warm ivory-stone paper (`#f4f2ec`) lifting crisp white cards in
light mode, deep charcoal-slate (`#101114`) lifting elevated slate cards in dark
mode, purposeful semantic colours paired with icons and line patterns for
colour-blind clarity, Bricolage Grotesque for display headings, Inter Variable
for copy and numbers, and Victor Mono Variable for target-language headwords.

---

## 0. Rules that override everything

These operator rules are enforced by unit tests (`tests/unit/design-rules.test.ts`).

1. **No single-side accent borders or 3D bottom lips on rounded corners.** Never
   put `border-l-3`, `border-l-4`, `border-b-2`, `border-b-3`, `border-t-2`, or
   hard bottom-lip shadows (`shadow-[0_2px_0_...]`) on any element with rounded
   corners (`rounded-*`). Every rounded box uses a **uniform border on all four
   sides** plus a soft neutral shadow (`shadow-xs`, `shadow-sm`, `shadow-md`).
   Single-side hairlines (`border-b`, `border-r`) belong ONLY on flat,
   square-cornered structural dividers (bars, sidebars, table rows).
2. **Never use em dashes in copy, use a comma instead.** This rule applies to
   user-facing strings, code comments, and CLI output.
3. **Never rely on colour alone (colour-blind accessibility).** Every semantic
   state combines **colour + icon + line or border pattern**:
   - **Target language / active blank:** Cobalt (`target`, `target-subtle`,
     `target-border`) + language/pen icon + **uniform 4-sided dashed border** on
     interactive blanks (`border-2 border-dashed border-target`, solid on focus).
   - **Right / ready:** Emerald (`success`, `success-subtle`, `success-border`) +
     check icon + **uniform solid border**.
   - **Miss / retry:** Crimson (`miss`, `miss-subtle`, `miss-border`) + X or
     retry icon + **uniform dashed border** (and `.bg-miss-striped` on progress
     bar segments).
   - **Grammar rule / hint:** Violet (`hint`, `hint-subtle`, `hint-border`) +
     book or lightbulb icon + **uniform dotted border**.
   - **Tappable target words & highlighted cue words:** Dotted text underline
     (`underline decoration-dotted decoration-2 underline-offset-4`), never a
     bottom border on a rounded box.

---

## 1. Principles

1. **Purposeful colour, never decoration.** Warm stone paper separates elevated
   white cards cleanly; cobalt signals the language you are learning; saffron
   marks primary actions; emerald, crimson and violet carry feedback and
   grammar context.
2. **Use desktop space wisely.** Never strand a 600 px strip inside an empty
   2000 px white void on desktop. At `lg:` and `xl:`, use balanced 2-column
   workspaces (`max-w-6xl`): an elevated focal card paired with a context rail
   (session progress, completed items, unit rule card, or side-by-side panes).
   Collapse cleanly into one calm column on 390 px phones.
3. **Global active learning language.** The sidebar (desktop) and header/drawer
   (mobile) keep the learner's active language (`person.activeLang`) always
   visible and one tap away. Practice, Make a Course, Community Courses, and
   Translate follow it automatically.
4. **Feedback is mandatory.** Every asynchronous action shows its state. A
   pending button displays a spinner and a dynamic label. A data update triggers
   a toast message. A destructive action opens a confirmation dialog.
   `window.confirm` is banned. Never leave the interface looking frozen.
5. **Dark mode is a first-class parallel palette**, not an inversion. Ship both
   light and dark tokens with every component.
6. **A control that names the data must name the data that was USED.** If a
   label and a query can be taken from two different values, take both from one.

---

## 2. Color tokens (Ink & Saffron)

Semantic tokens live in `app/app.css` as HSL triplets and Tailwind `@theme`
colours. Keep this table synced with `app/app.css`.

| Token | Light | Dark | Usage |
| --- | --- | --- | --- |
| `--background` | `45 25% 95%` | `225 12% 7%` | warm paper / dark slate canvas |
| `--card` | `0 0% 100%` | `222 16% 13%` | elevated card surfaces |
| `--surface-subtle` | `48 25% 97%` | `220 18% 10%` | nested prompt & stat panels |
| `--sidebar-background` | `44 24% 90%` | `223 14% 10%` | desktop navigation sidebar |
| `--foreground` | `40 8% 9%` | `220 14% 96%` | primary ink |
| `--muted-foreground` | `42 7% 34%` | `220 13% 69%` | secondary text |
| `--border` / `--border-strong` | `42 18% 83%` / `42 14% 70%` | `221 16% 20%` / `222 16% 28%` | hairlines & card outlines |
| `--primary` / `--primary-foreground` | `38 81% 50%` / `42 63% 6%` | `39 91% 56%` / `42 59% 6%` | saffron filled controls + dark ink |
| `--target` / `--target-subtle` / `--target-border` | `224 76% 48%` / `221 100% 97%` / `221 92% 78%` | `213 94% 68%` / `220 42% 16%` / `217 62% 42%` | target language, blanks, active lang badge |
| `--success` / `--success-subtle` / `--success-border` | `142 71% 29%` / `145 81% 96%` / `142 77% 73%` | `142 69% 58%` / `148 36% 14%` / `142 50% 34%` | right answers, offline ready |
| `--miss` / `--miss-subtle` / `--miss-border` | `0 74% 42%` / `0 86% 97%` / `0 94% 82%` | `0 91% 71%` / `0 38% 16%` / `0 54% 40%` | wrong answers, retry markers |
| `--hint` / `--hint-subtle` / `--hint-border` | `263 70% 50%` / `252 100% 98%` / `255 92% 85%` | `255 92% 85%` / `258 34% 17%` / `256 46% 42%` | grammar rules, hints, AI course badges |

**Saffron text contrast:** `--primary` takes dark ink (`--primary-foreground`)
on both light and dark themes. Never put white text on `--primary`.

**Colour is never the only signal (WCAG 1.4.1):** Every semantic state pairs
colour with an icon and a border or line style (solid for right/confirmed,
dashed for blanks and misses, dotted for grammar hints and tappable words,
diagonal stripe `.bg-miss-striped` for missed progress segments). Links stay
underlined at rest or sit inside an obvious button or card.

**Uniform borders on rounded surfaces:** Rounded elements (`rounded-*`) always
carry a uniform border on all four sides plus a soft neutral shadow. Never add
a thicker or contrasting `border-b-*`, `border-l-*`, `border-t-*`, or
`border-r-*` to a rounded element, and never add 3D bottom-lip shadows
(`shadow-[0_2px_0_...]`).

**Where semantic styling shows up:**

| Surface | Treatment |
| --- | --- |
| Primary action button | `bg-primary text-primary-foreground shadow-xs` (saffron + dark ink) |
| Target-language stage / badge | `bg-target-subtle border border-target-border text-target` + language/pen icon |
| Interactive exercise blank | `rounded-lg border-2 border-dashed border-target bg-card text-target` (uniform all 4 sides; solid border on focus) |
| Right / ready banner or tag | `bg-success-subtle border border-success-border text-success` + check icon |
| Miss / retry banner or tag | `bg-miss-subtle border border-dashed border-miss-border text-miss` + X or retry icon |
| Rule / hint reference box | `bg-hint-subtle border border-dotted border-hint-border text-hint` + book or lightbulb icon |
| Card titles, app-wide | `font-display` (Bricolage Grotesque) via `CardTitle`, never on live numbers (use `tabular-nums`) |
| Interactive row or chip hover     | `hover:border-brand-ink/40 hover:bg-primary/5`                                        |
| Active bottom-nav tab             | `bg-primary/5` plus an `after:` top rule at `bg-brand-ink`                             |
| Active sidebar row                | the `SidebarMenuButton` `isActive` state, which already carries the brand              |

**The PWA colours are a hand-kept copy.** `public/manifest.webmanifest` and the
two `theme-color` meta tags in `app/root.tsx` carry resolved hex values, because
neither a manifest nor a meta tag can read a CSS custom property. They are the
light and dark `--background` values, `#ffffff` and `#0a0a0a`. Change them in
the same edit as the token or the browser chrome drifts from the page. This is
not hypothetical: the meta tag held `#057a78`, an openplate teal, straight
through the M186 blue repalette and was only caught when this palette landed.

---

## 3. Surfaces

Build all UI from these surfaces. To introduce another one, define it here first.

**Translate page.** One column at every width, `mx-auto max-w-2xl`: the language
bar, the input card, the answer, and below them the page of the day. There is no
second column at any breakpoint. A two-column grid stood here once. It left half of
a desktop first visit empty, and it asked the language bar to line its edges up with
a grid the bar was not a cell of.

*The input card* is `rounded-2xl border bg-card p-5`. The focus ring goes around the
card and not around the field in it.

*The language bar is a three-cell grid:* source, swap button, target. It is not a
flex row, and `flex-wrap` is banned here. A grid can never wrap, and its cells keep
their place while a label changes. Selects, swap button and submit button are 44px
high, because this page is used with one hand on a phone.

**Page entry.** A looked-up text on the translate page and in the notebook. It
is a ruled row, not a card: `border-t`, no radius, no fill, at least 56px high.
Closed, it is sans: the text at 16px medium, its translation below in
`text-muted-foreground`. Opened, the line under study turns `font-mono` and its
words become buttons. A day of entries has one heading and one closing rule.
Entries never sit inside a card, and a card never sits between entries.

*Study line.* Each word is a button with a 1px ink rule at 50%. The open word is
a pressed control: `bg-primary text-primary-foreground`. One word is open per
line. The word note below is `bg-muted rounded-lg p-4` without a border.

*Two rules are stricter on Translate, Practice and Notebook.* There is no
`.surface-brand-soft` anywhere, and an empty state is three ruled lines instead of
a dashed panel. Block headings are sentence case at
14px semibold, not the 11px capitals of section 2, because a heading here often
holds a date or a rule name.

---

## 4. Typography

- **Body font: Inter Variable (`font-sans`) on `<body>`.** Inter serves as the
  voice for UI text and prose.
- **`font-mono` for technical strings**: device and model ids, phonetic
  transcriptions, and code blocks. Victor Mono Variable is the face.
- **`font-mono` for the word under examination, and for its translation.** This
  is a separate rule from the technical-string one above, and it is scoped
  narrowly: the line under study, the opened word with its meanings, and the
  exercises. It does NOT apply to closed rows of the notebook, which stay in
  `font-sans`: a saved row is a place in a collection, and the mono face is
  reserved for the word being looked at right now. It also does not apply to a
  gloss, an explanation, a usage note or an example sentence, which are prose
  ABOUT a word rather than the word.
- **Ink line.** An answer the reader writes stands on a 2px ink rule in
  `font-mono`, without a box.
- **The display face never sets text in a learned language.** The shipped
  Bricolage subset has no ş, ğ or İ, so a Turkish word would fall back in the
  middle of a line. Such text is `font-mono` or `font-sans`, and it carries
  `lang`.
- **Notes from an old topic room: only the headword is monospaced.** The term in
  the learned language, with its article, takes `font-mono`. Translations, notes, rule titles
  and every other line the room writes in the explanation language stay in
  `font-sans`. Sentences, examples and their translations are at least
  `text-base`.
- **Display face: Bricolage Grotesque (`font-display`)**, self-hosted in
  `public/fonts/`. Use it for the wordmark, page titles, and card titles. It is a grotesque, not a
  serif: the display serif this product used to carry is the face openplate
  carries in the same role, and a display sans over monospaced headwords reads
  as a tool rather than as a storybook. **Never on a live figure.** The shipped
  subset offers no tabular figures, so numbers shift width when values change.
  Always render dynamic numbers in `font-sans` with `tabular-nums`. Tabular
  figures have equal widths so columns align.
- Fonts are **self-hosted**: Import Inter and Victor Mono using
  `@fontsource-variable/*` packages in `root.tsx`. Declare Bricolage Grotesque
  using the `@font-face` block in `app/app.css`, over the single woff2 file in
  `public/fonts/`. Never load fonts from Google Fonts or an external CDN. This
  protects user privacy.
- Scale (standard Tailwind utilities):
  - Page title: `text-2xl font-semibold tracking-tight`
  - Hero: `text-4xl font-bold tracking-tight sm:text-5xl`
  - Card title: `text-lg font-semibold`
  - Body: `text-sm` by default, `text-base` for translations or example
    sentences
  - Meta, labels, badges: `text-xs`; muted meta: `text-xs text-muted-foreground`
- Set emphasis weights to `font-semibold`.
- **Foreign-language text carries a `lang` attribute.** Screen readers need this
  attribute to load the right voice for foreign text, such as a German example
  sentence. This accessibility feature is required.

---

## 5. Shape, elevation, spacing

- Corner radii: Use `rounded-md` for buttons, inputs, and thumbnails. Use
  `rounded-lg` for cards and dialogs as the default curve. Use `rounded-xl` for
  feature tiles and `rounded-2xl` for the input card of the translate page. Use `rounded-full`
  for pills, chips, and status dots.
- **`--radius` is `0.75rem`, and the whole ladder derives from it.** It was
  `0.5rem` until the Kenning mark landed: the mark is a stack of generously
  rounded cards, so the interface rounds to match. `xl` and `2xl` are derived in
  `@theme` too, which they were not before. Tailwind ships them as fixed values,
  so raising `--radius` alone would have made `rounded-lg` and `rounded-xl` the
  same curve and quietly collapsed the bottom of this ladder. Deriving all four
  steps shifts the ladder as a unit, which is why no component had to change to
  keep its place in it. Change `--radius` and every step moves together; hardcode
  a step and it stops moving.
- Shadows: Use `shadow-sm` at rest, `hover:shadow-md` on interactive cards, and
  `shadow-lg` on overlays. Never apply heavier shadows to elements at rest.
- **Shadows are neutral black at low alpha.** The `--shadow-*` scale is
  redefined in `@theme` over `hsl(0 0% 8%)`. It was tinted `hsl(28 40% 12%)`
  while the surfaces were warm cream; on a pure white page a tinted shadow reads
  as a stain. Alpha does all the work. Use the `shadow-*` utilities as normal,
  they pick this up for free. Never write a raw `box-shadow`.
- Interactive-card hover recipe: Apply `transition-all duration-200
  hover:shadow-md hover:border-brand-ink/40`. Omit `dark:` prefixes because the
  tokens adapt to the active theme automatically.
- Page container: Use `mx-auto max-w-3xl px-4 sm:px-6`. The translate page
  is narrower still at `max-w-2xl`, see section 3. Keep the single-column layout
  narrow. Full-width translation text is hard to read.
- Single column is the default and the burden of proof sits on a second one. A
  screen here holds a short question and a short answer, so a second column
  mostly buys empty space plus a second set of edges to keep aligned.
- Vertical rhythm: Use `space-y-6` between page sections, `space-y-4` inside
  cards, and `gap-2` between form labels and inputs.

---

## 6. The shell

The wrapper in `app/components/app-wrapper.tsx` renders both responsive layouts.
Its header carries one control on the right at every breakpoint, the avatar menu
(`app/components/avatar-menu.tsx`): an avatar circle alone below `sm`, with a
short label beside it from `sm` up. The app works without an account, so
nothing in the shell asks for one. The two doors are `/sign-up` and `/sign-in`.
Sync is a consequence of holding an account and is never presented as something a
reader sets up.

**The menu holds the account and the device, never a copy of the navigation.**
Top to bottom: the reader's address, or a line saying nobody is signed in; the
one account door, sign out or sign in, chosen by `resolveAvatarMenuDoor`; a row
to `/account` when signed in; a row to `/settings`; then the theme and the app
language, each a segmented strip of Radix radio items. The theme strip keeps the
menu open on a pick, because comparing light and dark means looking at the page
behind it; the language strip reloads the document, so it closes. The address
used to sit bare in the header, where it took most of a 390px phone's header row
and crowded the screen title; a fixed-width trigger is what removed that, and
the `max-w-[40%]` cap that used to contain it is gone with it.

An account is an address and a password. `/sign-up` asks for the address, and the
password is chosen behind the mailed link. `/sign-in` is a plain form. A reader who
forgets their password uses `/forgot-password` to request a mailed reset link;
no screen in this flow shows a secret the app cannot show again.

- **Mobile:** A fixed bottom tab bar (`app/components/bottom-nav.tsx`) carries the
  three places: Translate, Practice and Notebook. A left-side slide-out drawer holds
  the full site map with Settings and Account. A practice session and a talk are
  full pages, and there the bar is gone.
- **Desktop (`md` and up):** A collapsible sidebar
  (`app/components/app-sidebar.tsx`) displays the full site map, placing
  configuration options below a divider rule.

All three navigation views read from ONE catalog exported by `app-sidebar.tsx`.
Update labels and paths in that single file. This shared source prevents routing
mismatches between menus.

The bottom bar has three equal, flat tabs and no raised button in the middle.

**A signed-out reader gets the same navigation.** The three places work on what is on
the device. Only the row to `/super` depends on the account, and it is left out of the
page for everybody who is not a superadmin.

---

## 7. Motion and feedback (non-negotiables)

- **Pending buttons:** Every active submit button disables itself and renders
  `Loader2` with `animate-spin` and status copy ("Searching...", "Saving...").
  Never swap text without an indicator.
- **Long operations** (a download, or a model on the device): Say what is going on
  and how far it is. Avoid multi-second delays without
  feedback.
- **Toasts** (sonner, mounted once in `root.tsx`): Show a success notification
  for every data change. Support theme changes dynamically without hardcoding
  `theme="light"`. Position toasts clear of the bottom tab bar.
- **Destructive actions:** Require an `AlertDialog` confirmation with a
  destructive button style and a loading spinner.
- **Radix enter and exit:** Apply the default `tw-animate-css` state animations.
- **View transitions:** Wrap internal links in `app/components/link.tsx`. This
  file defaults react-router's `viewTransition` setting to true, creating a
  200ms document cross-fade. Avoid custom shared-element transitions until views
  share stable elements across routes.
- **Reduced motion** is handled by media queries in `app.css`. These queries
  disable view transitions and toast animations. Because the app lacks a manual
  motion setting, the system media query is the sole control.
- **The waiting vocabulary** uses two classes from `app.css`: `.pulse-soft` and
  `.loading-dots`. Use them only when an operation is pending. Never apply them
  as decoration on static content.

---

## 8. Dark mode

Dark mode uses class-based styling via `.dark` on `<html>`. A custom toggle in
localStorage supports light, dark, and system options. An inline script in
`root.tsx` injects the class before the browser paints to prevent theme
flashing. Provide both light and dark styles for every new component. Overlays
and toast notifications must read the active theme instead of hardcoding one.

---

## 9. Voice

Use one consistent voice: **warm, plainspoken, non-shaming, and literally
true.** Apply these priority rules:

1. **Never imply the user failed.** The app exists because users need help with
   unfamiliar words. Focus copy on the WORD or the DATA, not the user. Avoid
   streak guilt and warnings like "you haven't studied since...".
2. **Never claim more than is true.** State clearly when a dictionary lacks an
   entry. Say when a translation is a guess of an engine and not an entry of a
   dictionary. Write honest messages with warmth, not false comfort.
3. **Sentence case, ordinary words.** Use sentence case for button text. Avoid
   technical terms like "instance", "invalid", or "payload" in user-facing
   views. Use "Log in" everywhere instead of "Login" or other variations.
4. **Confirmations end in a period and state the outcome.** Write "Saved to your
   list." or "List deleted."
5. **Empty is not an error.** Write "Your saved words will collect here." Never
   write "No data", "Nothing found", or "No results".
6. **"Coming soon" is a dead end.** Explain what is missing, provide current
   workarounds, and estimate how long the alternative takes.
7. **One phrasing per idea.** Do not duplicate text across different screens.
8. **All copy and all translations go through the `wordsmith` skill (dev-tools plugin).** Never
   write or translate interface strings by hand. The skill blocks changes that
   drop keys or translate code placeholders, preventing human errors.

---

## 10. Don'ts

- No em dashes. See section 0.
- No thick left border accents. See section 0.
- No new accent colors, and no brand wash outside the place named in section 2. Never hardcode color values in
  components.
- No raw Tailwind palette utilities in app code, such as `text-sky-*`,
  `bg-blue-*`, or `bg-zinc-*`. Reference brand and neutral values through design
  tokens. Place raw color values in `app/app.css` only.
- No `window.confirm` and no `window.alert`.
- No unlabeled spinners in page content. Attach spinners directly to the
  triggering element.
- No Google Fonts and no CDN assets. Self-host all resources.
- No custom card or badge utility combinations when an existing recipe applies.
- No hero card, and no two-column layout on the translate page, at any breakpoint.
  See section 3.
- No `flex-wrap` on a row whose cells have to line up with something below
  them. Use a grid, so the alignment is a property of the layout rather than of
  the current viewport width.
- No label, chip or select rendered from the value the reader REQUESTED when the
  app resolved a different one. See principle 6.
