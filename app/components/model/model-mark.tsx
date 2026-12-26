import { Cpu } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/** The mark of model text. It looks like the 'model' source mark of the word note, so the two read as one voice. */
export function ModelMark() {
  const { t } = useTranslation('word');
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-ink px-2 py-0.5 text-xs font-semibold whitespace-nowrap">
      <Cpu className="size-3.25" aria-hidden="true" />
      {t('word:sourceAi')}
    </span>
  );
}

/** The mark, and under staging the line that no fluent reader has read this yet. */
export function MarkedModel({ unread }: { unread: boolean }) {
  const { t } = useTranslation('explain');
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <ModelMark />
      {unread && <span className="text-xs text-muted-foreground">{t('explain:unread')}</span>}
    </span>
  );
}
