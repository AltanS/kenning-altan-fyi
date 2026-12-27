# kenning.altan.fyi Design Language

This product has its own look. A pure neutral scale on every surface, the
mark's amber on the controls and nowhere else, a display grotesque for the chrome, and monospaced
headwords. The chrome means the surrounding browser frame and UI shell. The
visual feel is a quiet study tool: clean, text-forward, and unhurried. It is
neither a playful consumer app nor a dense dashboard.

The palette has moved twice, and the reason matters more than the values. It
was teal and a display serif until M186, both copied from openplate
(`openplate/DESIGN.md`), a sibling product. It became "Open blue" in M186, the
operator's own choice. It became warm on 2026-09-05, read off the
Kenning brand mark, a stack of rounded cards drawn in amber and coral. It became
monochrome on 2026-09-06, when two attempts at a warm brand colour both read as
brown and the operator chose "Mono Amber" from a ten-palette playground. The
mark still came first: its amber is the one colour that survived. Do not read a
token value or a font name back out of openplate, and do not repaint a token
without asking what it does to the mark.

What DOES still come from openplate is the component library: the shadcn
primitives under `app/components/ui/` and the shape of the outer shell. That
shared base saves work and keeps the two products structurally familiar, and it
carries no colour and no face of its own, so the two can look nothing alike and
still share it. This document defines the interface rules for THIS product. Use
these recipes for all new UI. Do not invent new patterns.

---

## 0. Two rules that override everything

These operator rules are enforced by a unit test
(`tests/unit/design-rules.test.ts`). Code review forgets, but tests run on every
build.

1. **Never use a thick left border to accentuate an element.** Do not use
   `border-l-4`, `border-l-[3px]`, `border-left: 4px`, or `border-left: 3px`.
   Lift a block with a background wash, a full hairline border, or an icon.
2. **Never use em dashes in copy, use a comma instead.** This rule applies to
   user-facing strings, code comments, and CLI output.

---

## 1. Principles

1. **Neutrals carry everything, the amber carries the action.** Almost every
   element is a pure neutral. Reserve the amber for elements that need user focus: the
   primary button and a pressed control. No screen has a hero card.
2. **The word is the subject.** Treat a search result as writing, not as a data
   row. Format text with care: set a readable line width, add generous line
   spacing, and maintain clear contrast between the translation, the
   explanation, and the examples.
3. **Feedback is mandatory.** Every asynchronous action shows its state. A
   pending button displays a spinner and a dynamic label. A data update triggers
   a toast message. A destructive action opens a confirmation dialog.
   `window.confirm` is banned. Never leave the interface looking frozen.
4. **Dark mode is a first-class parallel palette**, not an inversion. Every
   recipe below includes an explicit dark variant. Ship both palettes with every
   new component.
5. **Soft but dense.** Combine generous corner curves, subtle shadows, and
   compact data density.
6. **A control that names the data must name the data that was USED.** Where the
   app resolves, repairs or detects a value, the control shows the resolved
   value, never the one the reader asked for. The language bar rendered the
   requested target `Deutsch` over results that were already in English, and
   every result link on the same page said `to=en`. Nothing on
   screen looked broken, which is what makes this class of bug expensive. If a
   label and a query can be taken from two different values, they eventually
   will be, so take both from one.

---

## 2. Color tokens

Semantic tokens live in `app/app.css` as HSL triplets, following shadcn
convention. Every surface and hairline border is a pure neutral: zero
saturation, no tint in either direction. The one colour in the interface is the
mark's amber, and it appears only on filled controls. The values below are the
ones in `app/app.css`. Change them in one place and copy them here in the same
edit: a token table that drifts from the stylesheet is worse than no table.

| Token                  | Light           | Dark            | Usage                         |
| ---------------------- | --------------- | --------------- | ----------------------------- |
| `--background`         | `0 0% 100%`     | `0 0% 4%`       | page                          |
| `--foreground`         | `0 0% 8%`       | `0 0% 97%`      | text                          |
| `--card`               | `0 0% 100%`     | `0 0% 8%`       | card surfaces                 |
| `--muted`              | `0 0% 96%`      | `0 0% 14%`      | hover surfaces, subdued fills |
| `--accent`             | `0 0% 93%`      | `0 0% 17%`      | hover surfaces, subdued fills |
| `--muted-foreground`   | `0 0% 38%`      | `0 0% 70%`      | secondary text                |
| `--border` / `--input` | `0 0% 86%`      | `0 0% 18%`      | hairlines                     |
| `--primary`            | `39 95% 54%`    | `39 95% 58%`    | filled controls only          |
| `--primary-foreground` | `0 0% 8%`       | `0 0% 6%`       | dark ink ON primary           |
| `--brand-ink`          | `0 0% 8%`       | `0 0% 97%`      | brand text, hairlines, indicators |
| `--brand-1`            | `39 95% 54%`    | `39 95% 60%`    | the amber washes              |
| `--destructive`        | `356 78% 42%`   | `356 85% 66%`   | delete, disconnect            |
| `--success`            | `150 75% 26%`   | `150 64% 55%`   | confirmed state               |
| `--warning`            | `40 96% 27%`    | `42 95% 58%`    | caution state                 |
| `--ring`               | `0 0% 8%`       | `0 0% 97%`      | focus rings                   |

**The page and the card are both pure white, and that is the palette.** Cards
separate by their border, never by their fill. The greys (`--muted`, `--accent`,
`--secondary`, the `--sidebar-*` set) carry hover, chrome and depth. Never
reintroduce a tinted page to "lift" a card.

**Mono Amber, chosen 2026-09-06.** The operator picked this from a ten-palette
playground built on one real screen. Two warm palettes were rejected before it,
and the history is kept here because it explains the shape of the tokens.

**Saturation is literally zero on every surface, hairline and glyph.** The
mark's amber is the only colour in the interface, and it lands on exactly one
kind of thing: a filled control. Everything a warm palette said with hue, this
one says with weight, spacing and a hairline.

**Why the two warm palettes failed.** The mark is drawn in `hsl(39 95% 54%)`
amber and `hsl(7 93% 62%)` coral. That amber measures **1.93:1** on white, so
`--primary` was twice the amber darkened until white text could sit on it:
`hsl(32 90% 30%)`, then `hsl(18 95% 40%)`. Both cleared 4.5:1 and both read as
brown. Darkening a 54%-lightness amber that far IS brown. The constraint was
never the amber, it was the white text.

**So the text flips, and that survives into this palette.** `--primary` is the
drawn amber untouched and it takes a near-black `--primary-foreground`, which
measures **9.51:1** on it in light and **10.47:1** in dark. Buttons are the
colour of the logo. Never put white text on `--primary`.

**`--brand-ink` is not a colour here, and it is still a token.** A fill can take
dark text; a glyph cannot. Brand-weighted TEXT owes 4.5:1 to the page and the
amber gives 1.93:1, so under this palette every brand glyph, hairline, focus
ring and 2px indicator resolves to the page's own ink: `0 0% 8%` light,
`0 0% 97%` dark. Keep the token separate from `--foreground`. Repointing it is
how brand colour returns to the text if this palette ever softens, and
collapsing the two would make that a find-and-replace across 30 call sites.

**Colour is never a link's only cue, because here there is no colour to spare.**
A link that was `text-brand-ink hover:underline` is invisible as a link under
this palette. Every such link is underlined at rest. Hover states that only
changed the text colour now change the underline instead. Any NEW link follows
the same rule: underline at rest, or a shape the reader can see without hue.

**The mark's coral is no longer a token.** `--brand-2` had one job, the middle
stop of a wash, and a monochrome palette has no room for a second hue in a wash. The mark still draws its coral card
as a literal in `kenning-mark.tsx`, because a mark is artwork and never reads a
UI token, so the logo is unchanged.

**Shadows are neutral black.** They were tinted hue 28 while the surfaces were
warm cream. On a pure white page a tinted shadow reads as a stain.

The measured values, so nobody re-derives them: `--foreground` is 18.36:1 on the
light page, `--muted-foreground` 6.20:1. In dark, `--foreground` is 17.19:1 on
the card, `--muted-foreground` 8.71:1, and the amber as a fill 10.05:1.

**The three state tokens, and the one honest weakness in them.** `--destructive`,
`--success` and `--warning` are the only status colours. `--success` and
`--warning` are new: the badge, alert and toast primitives were carrying raw
`green-*`, `amber-*` and `orange-*` utilities, which stayed cold and un-themed
when the palette went warm. Soft fills are alpha over the token
(`bg-success/10 text-success`), so neither needs a `-foreground`. Measured as
text: success 5.83:1 light and 9.65:1 dark, warning 5.96:1 and 10.62:1,
destructive 6.26:1 and 5.68:1.

`--destructive`, `--success` and `--warning` are the ONLY saturated colours in
the app besides the amber. In a monochrome interface that makes them carry more
weight than they did, which is correct: a state is exactly what should interrupt
a neutral page. Dark `--destructive` was `0 70% 45%` before 2026-09-05 and
measured **3.08:1** on the dark card, below the 4.5:1 floor. That was a live
accessibility failure and it stays fixed.

**`--warning` sits close to `--primary`, and this palette makes that worse, not
better.** The brand IS amber and amber is what caution looks like. There is no
warm hue left that reads as "caution" and not as "brand". So the rule is not a
colour rule: **a warning state must always carry its icon, and
colour is never its only signal.** That is WCAG 1.4.1 regardless, and here it is
also the thing that makes the state legible at all. Never ship a warning that is
distinguished by hue alone, and never put a `--warning` fill next to a
`--primary` one.

**`--brand-1` is not a second primary.** It is the drawn amber at full strength
and it has one job: the stops of the wash below. It carries no text, no control,
no state and no meaning, which is why full strength is safe: the wash puts it
under 0.15 alpha, where contrast does not apply. `--brand-1` and
`--primary` hold the same value today and are still separate tokens. One is a
wash, the other is a control surface, and a future control-contrast fix must not
repaint the wash with it.

**Brand discipline.** Every neutral in the app is untinted. There is one saturated
surface, `.surface-brand-soft` in `app.css`: a gradient over
`hsl(var(--brand-1) / ...)`, paired with `border-dashed`. Only the offline screen
uses it. Cards, rows and inputs use `bg-card` and never take a brand fill, and
there is no hero card on any screen.

**Where the brand shows up otherwise**, use only these token-based treatments:

| Surface                          | Treatment                                                                            |
| -------------------------------- | ------------------------------------------------------------------------------------ |
| Section labels above a block      | `text-[11px] font-semibold uppercase tracking-[0.11em] text-brand-ink`, optional hairline at `bg-brand-ink/20` |
| Card titles, app-wide             | `font-display` (Bricolage Grotesque) via the `CardTitle` primitive, never on a live figure |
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
