import { useTranslation } from 'react-i18next';

import { RuledLines } from './ruled';

/** While the content is read, or the plan is made. The words come late, because most of the time nobody has to wait. */
export function ContentLoading({ isPlanning = false }: { isPlanning?: boolean }) {
  const { t } = useTranslation('practice');
  return (
    <output className="block">
      <p className="animate-in text-sm text-muted-foreground duration-300 fill-mode-both fade-in delay-700">
        {t(isPlanning ? 'planning' : 'loading')}
      </p>
      <RuledLines />
    </output>
  );
}
