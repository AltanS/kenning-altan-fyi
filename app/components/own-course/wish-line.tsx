/** The wish as a written line of the page. */
import { useTranslation } from 'react-i18next';

export function WishLine({ text }: { text: string }) {
  const { t } = useTranslation('own');
  return (
    <div className="mt-5">
      <p className="text-xs text-muted-foreground">{t('yourWish')}</p>
      <p className="mt-0.5 border-b-2 border-brand-ink px-1 pb-1.5 font-mono text-lg leading-snug font-semibold wrap-anywhere">{text}</p>
    </div>
  );
}
