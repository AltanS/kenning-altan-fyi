import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';

export function LookUpButton({ isMain }: { isMain: boolean }) {
  const { t } = useTranslation('practice');
  return (
    <Button asChild variant={isMain ? 'default' : 'outline'} className="h-11 px-4">
      <Link to="/">{t('emptyAction')}</Link>
    </Button>
  );
}
