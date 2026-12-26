import { Cpu } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { QuietButton } from './quiet-button';

export function ModelOfferView({ size, onRefuse }: { size: string; onRefuse: () => void }) {
  const { t } = useTranslation('explain');
  return (
    <div className="flex flex-wrap items-center gap-x-5 border-t pt-3">
      <p className="flex items-start gap-2 text-sm">
        <Cpu className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {t('offer', { size })}
      </p>
      <Link
        to="/settings#ai"
        className="flex min-h-11 items-center text-sm text-brand-ink underline underline-offset-4"
      >
        {t('offerAction')}
      </Link>
      <QuietButton onClick={onRefuse}>{t('offerNo')}</QuietButton>
    </div>
  );
}
