import { useTranslation } from 'react-i18next';

import { UnitRow } from '#app/components/page/unit-link';
import { useUnitTitle } from '#app/components/page/use-unit-title';
import type { Lang } from '#app/lib/lang';

/** Our own card is the more reliable part, above all beside a small model, so the row says whose card it is. */
function CardLink({ unitId, lang }: { unitId: string; lang: Lang }) {
  const { t } = useTranslation('tutor');
  const title = useUnitTitle(lang, unitId);
  return title === null ? null : <UnitRow unitId={unitId} title={t('ask.fromCard', { title })} />;
}

/** The rule cards that the model was told about, once each. The titles come from the page services. */
export function CardLinks({ unitIds, lang }: { unitIds: readonly string[]; lang: Lang }) {
  if (unitIds.length === 0) return null;
  return (
    <div className="mt-2 empty:hidden">
      {[...new Set(unitIds)].map((unitId) => (
        <CardLink key={unitId} unitId={unitId} lang={lang} />
      ))}
    </div>
  );
}
