/** The day of the daily nudge, on the reader's own clock. Pure, so both stores share it. */
/** Two digits, so `2026-09-03` never comes out as `2026-9-3` and text comparison stays sound. */
function padded(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * The device's local calendar date as `YYYY-MM-DD`.
 *
 * LOCAL GETTERS, NOT `toISOString`. The ISO form is UTC, so a reader in Berlin
 * opening the app at 00:30 would be told it is still yesterday, and one in
 * Auckland would roll over in the middle of their afternoon. The whole point of
 * this value is the reader's own midnight.
 *
 * Pure, and takes its `Date` from the caller, so a test can drive a year of
 * boundaries without touching the system clock.
 */
export function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${padded(date.getMonth() + 1)}-${padded(date.getDate())}`;
}

/**
 * Whether the nudge may appear right now.
 *
 * Pure, and the whole once-per-day rule. Any date other than today's means the
 * nudge has not been shown today: that covers the first ever visit (`null`),
 * yesterday, and a device whose clock was moved backwards, all of which should
 * show it rather than swallow it.
 *
 * @param shownOn - the stored local date, or null when the nudge has never been shown here.
 * @param today - the device's local date right now, from {@link localDateKey}.
 */
export function shouldShowNudge({ shownOn, today }: { shownOn: string | null; today: string }): boolean {
  return shownOn !== today;
}
