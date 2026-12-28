import { Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Input } from '#app/components/ui/input';

/** The one field that looks through the notebook, on "By day" and on "Saved". */
export function SearchField({ value, onSearch }: { value: string; onSearch: (text: string) => void }) {
  const { t } = useTranslation('notebook');
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <Input
        type="search"
        className="min-h-11 pl-9"
        aria-label={t('find')}
        placeholder={t('find')}
        value={value}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => onSearch(event.target.value)}
      />
    </div>
  );
}
