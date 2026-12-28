/**
 * What a box or a pill says at a glance. Every meaning has a line and an icon beside its colour, so nobody needs the
 * colour to read it: solid for what is asked or right, dashed for a blank or a miss, dotted for a rule or a hint.
 */
export type Tone = 'neutral' | 'target' | 'hint' | 'success' | 'miss';

/** The line and the ground. The shape belongs to the one who uses it. */
export const TONE_BOX = {
  neutral: 'border border-border bg-surface-subtle',
  target: 'border border-target-border bg-target-subtle',
  hint: 'border border-dotted border-hint-border bg-hint-subtle',
  success: 'border border-success-border bg-success-subtle',
  miss: 'border border-dashed border-miss-border bg-miss-subtle',
} as const satisfies Record<Tone, string>;

/** For an icon and for the few words of a pill. A sentence stays in the ink of the page. */
export const TONE_INK = {
  neutral: 'text-muted-foreground',
  target: 'text-target',
  hint: 'text-hint',
  success: 'text-success',
  miss: 'text-miss',
} as const satisfies Record<Tone, string>;
