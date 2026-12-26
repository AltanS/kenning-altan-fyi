import { useTranslation } from 'react-i18next';

export default function NotesRoute() {
  const { t } = useTranslation('notebook');
  return <h2 className="font-display text-base font-semibold">{t('notes')}</h2>;
}
