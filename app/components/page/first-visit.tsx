import { useTranslation } from 'react-i18next';

import { StudyLine } from '#app/components/page/study-line';
import type { Lang } from '#app/lib/lang';

/** What the app is, in one line, for somebody who has written nothing yet, and where their words go. */
export function FirstHeading({ isSignedIn }: { isSignedIn: boolean }) {
  const { t } = useTranslation('translate');
  return (
    <div className="py-1">
      <h2 className="font-display text-[1.75rem] leading-[1.15] font-semibold tracking-[-0.02em]">
        {t('firstHeading')}
      </h2>
      <p className="mt-2 text-muted-foreground">{t(isSignedIn ? 'firstBodySignedIn' : 'firstBody')}</p>
    </div>
  );
}

const EXAMPLE = 'En yakın durak nerede?';

/** A sentence whose words can be tapped before anything big is downloaded. The word list alone answers. */
export function FirstExample({ ui }: { ui: Lang }) {
  const { t } = useTranslation('translate');
  const source = t('example.source');
  return (
    <section className="mt-3">
      <h2 className="pb-2 text-sm font-semibold">{t('exampleLabel')}</h2>
      <div className="border-t pt-3 pb-4">
        <p lang={ui} className="text-[1.0625rem]">
          {source}
        </p>
        {/* Nobody looked this up, so its words do not go into practice by themselves. A star still puts one there. */}
        <StudyLine text={EXAMPLE} lang="tr" into={ui} gloss={source} entryId={null} goesIntoPractice={false} />
      </div>
      <p className="pt-3 text-sm text-muted-foreground">{t('emptyPage')}</p>
    </section>
  );
}
