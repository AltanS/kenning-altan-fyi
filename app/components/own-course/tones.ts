/**
 * What a box or a pill says at a glance. Every meaning has a line and an icon beside its colour, so nobody needs the
 * colour to read it: solid for what is under way or done, dashed for what went wrong, dotted for what a model says.
 */
export type Tone = 'target' | 'success' | 'miss' | 'hint' | 'neutral';

/** The line and the ground. The shape belongs to the one who uses it. */
export const BOX = {
  target: 'border border-target-border bg-target-subtle',
  success: 'border border-success-border bg-success-subtle',
  miss: 'border border-dashed border-miss-border bg-miss-subtle',
  hint: 'border border-dotted border-hint-border bg-hint-subtle',
  neutral: 'border bg-surface-subtle',
} as const satisfies Record<Tone, string>;

/** For an icon, and for the few words of a pill. A sentence stays in the ink of the page. */
export const INK = {
  target: 'text-target',
  success: 'text-success',
  miss: 'text-miss',
  hint: 'text-hint',
  neutral: 'text-muted-foreground',
} as const satisfies Record<Tone, string>;
