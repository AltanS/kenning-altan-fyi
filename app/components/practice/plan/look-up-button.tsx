import { Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';

export function LookUpButton({ isMain }: { isMain: boolean }) {
  const { t } = useTranslation('practice');
  return (
    <Button asChild variant={isMain ? 'default' : 'outline'} className="h-12 px-5 text-base max-sm:w-full">
      <Link to="/">
        <Search aria-hidden="true" />
        {t('emptyAction')}
      </Link>
    </Button>
  );
}
