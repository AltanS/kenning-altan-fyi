import { useTranslation } from 'react-i18next';

import { TARGET_PANE } from '#app/components/page/answer-card';
import { WithNoteSlot } from '#app/components/page/note-slot';
import { StudyLine } from '#app/components/page/study-line';
import type { Lang } from '#app/lib/lang';

/** What the app is, in one line, for somebody who has written nothing yet, and where their words go. */
export function FirstHeading({ isSignedIn }: { isSignedIn: boolean }) {
  const { t } = useTranslation('translate');
  return (
    <div className="max-w-2xl py-1">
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
    <WithNoteSlot>
      <section className={TARGET_PANE}>
        <h2 className="text-sm font-semibold">{t('exampleLabel')}</h2>
        <p lang={ui} className="mt-3 text-[1.0625rem]">
          {source}
        </p>
        {/* Nobody looked this up, so its words do not go into practice by themselves. A star still puts one there. */}
        <StudyLine text={EXAMPLE} lang="tr" into={ui} gloss={source} entryId={null} goesIntoPractice={false} />
      </section>
    </WithNoteSlot>
  );
}
