/**
 * What stands beside a solved line. While the session runs it says how that one answer went. The day on which the
 * card comes back stands there only at the end: every later answer to the same rule can still move it.
 */
import type { TFunction } from 'i18next';

import type { Card } from '#app/lib/tutor/types';
import type { Tone } from '../ui/tones';
import type { LineStatus, WrittenLine } from './written-line';

export type StatusIcon = 'check' | 'again' | 'pencil' | 'none';

export interface LineNote {
  icon: StatusIcon;
  text: string;
}

export interface LineNoteInput {
  line: Pick<WrittenLine, 'status'>;
  card: Card | undefined;
  today: number;
  /** True once every answer of the session is written. */
  isFinal: boolean;
  t: TFunction<'session'>;
}

const RUNNING = {
  right: { icon: 'check', key: 'lineRight' },
  missed: { icon: 'again', key: 'lineMissed' },
  judged: { icon: 'pencil', key: 'endSelf' },
  repeat: { icon: 'again', key: 'lineRepeat' },
} as const satisfies Record<LineStatus, { icon: StatusIcon; key: string }>;

/** The colour and the line of the pill. A miss keeps its dashes at the end, beside the day it comes back. */
export const LINE_TONES = {
  right: 'success',
  missed: 'miss',
  judged: 'neutral',
  repeat: 'neutral',
} as const satisfies Record<LineStatus, Tone>;

/** null at the end for a card that is not known, for example after an answer that could not be saved. */
export function lineNote({ line, card, today, isFinal, t }: LineNoteInput): LineNote | null {
  const { icon, key } = RUNNING[line.status];
  if (line.status !== 'repeat' && card?.status === 'hidden') return { icon: 'none', text: t('lineHidden') };
  if (!isFinal || line.status === 'repeat') return { icon, text: t(key) };
  if (card === undefined) return null;
  if (line.status === 'judged') return { icon, text: t(key) };
  const days = card.dueDay - today;
  return { icon, text: days <= 1 ? t('endAgain') : t('endLater', { days }) };
}
