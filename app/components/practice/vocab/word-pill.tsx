import { CalendarClock, Check, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Pill } from '../ui/pill';
import type { WordState } from './word-stack';

const PILLS = {
  due: { tone: 'target', icon: CalendarClock, label: 'reason.due' },
  practised: { tone: 'success', icon: Check, label: 'vocab.practised' },
  new: { tone: 'neutral', icon: Plus, label: 'part.new' },
} as const;

/** Where a word stands, with a sign beside the colour. */
export function WordPill({ state }: { state: WordState }) {
  const { t } = useTranslation('practice');
  const { tone, icon, label } = PILLS[state];
  return (
    <Pill tone={tone} icon={icon} className="shrink-0">
      {t(label)}
    </Pill>
  );
}
