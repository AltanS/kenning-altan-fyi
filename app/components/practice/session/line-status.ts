/** What stands beside a solved line. It is read from the card of today, so an older line never turns false. */
import type { TFunction } from 'i18next';

import type { Card } from '#app/lib/tutor/types';
import type { WrittenLine } from './written-line';

export type StatusIcon = 'check' | 'again' | 'pencil' | 'none';

export interface LineNote {
  icon: StatusIcon;
  text: string;
}

export interface LineNoteInput {
  line: Pick<WrittenLine, 'status'>;
  card: Card | undefined;
  today: number;
  t: TFunction<'session'>;
}

/** null while the card is not known, for example after an answer that could not be saved. */
export function lineNote({ line, card, today, t }: LineNoteInput): LineNote | null {
  if (line.status === 'repeat') return { icon: 'again', text: t('lineRepeat') };
  if (card === undefined) return null;
  if (card.status === 'hidden') return { icon: 'none', text: t('lineHidden') };
  if (line.status === 'judged') return { icon: 'pencil', text: t('endSelf') };
  const days = card.dueDay - today;
  return {
    icon: line.status === 'missed' ? 'again' : 'check',
    text: days <= 1 ? t('endAgain') : t('endLater', { days }),
  };
}
