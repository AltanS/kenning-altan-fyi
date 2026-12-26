import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '#app/components/ui/button';
import { reportError } from '#app/lib/report-error';
import { useContentSource } from '../content/content-context';
import type { LanguageContent } from '../content/language-content';
import { languageName } from '../text/language-name';
import { TextButton } from '../ui/text-link';

type Download = { state: 'idle' } | { state: 'running'; percent: number } | { state: 'failed' };

/** At least 0.1, so that a small pack never reads "0 MB". */
const megabytes = (bytes: number): number => Math.max(0.1, Math.round(bytes / 100_000) / 10);

function GetCourse({ content, bytes, onReady }: { content: LanguageContent; bytes: number; onReady: () => void }) {
  const { t, i18n } = useTranslation('practice');
  const { t: tCommon } = useTranslation('common');
  const source = useContentSource();
  const [download, setDownload] = useState<Download>({ state: 'idle' });

  const start = async (): Promise<void> => {
    setDownload({ state: 'running', percent: 0 });
    try {
      await source.getCourse(content.lang, (received, total) =>
        setDownload({ state: 'running', percent: total === 0 ? 0 : Math.round((received / total) * 100) }),
      );
      onReady();
    } catch (error) {
      reportError(error, { operation: 'get-course', lang: content.lang });
      setDownload({ state: 'failed' });
    }
  };

  const size = tCommon('common.mb', { n: megabytes(bytes).toLocaleString(i18n.language) });
  return (
    <div className="border-y py-3.5">
      <p>{t('noPack', { language: languageName(content.lang, i18n.language) })}</p>
      <p className="text-sm text-muted-foreground">{t('noPackBody')}</p>
      <Button
        type="button"
        variant="outline"
        pending={download.state === 'running'}
        className="mt-3 h-11 tabular-nums"
        onClick={() => void start()}
      >
        {download.state === 'running' ? t('gettingCourse', { percent: download.percent }) : t('getCourse', { size })}
      </Button>
      <div aria-live="polite">{download.state === 'failed' && <p className="mt-2 text-sm">{t('getFailed')}</p>}</div>
    </div>
  );
}

/** Why the course is not here. Practice on own words goes on in each case, and the text says so. */
export function CourseNotice({ content, onReload }: { content: LanguageContent; onReload: () => void }) {
  const { t, i18n } = useTranslation('practice');
  const { course, lang } = content;
  if (course.state === 'ready') return null;
  if (course.state === 'absent') return <GetCourse content={content} bytes={course.bytes} onReady={onReload} />;
  if (course.state === 'none')
    return (
      <p className="border-y py-3.5 text-sm text-muted-foreground">
        {t('courseNone', { language: languageName(lang, i18n.language) })}
      </p>
    );
  return (
    <div className="border-y py-3.5 text-sm">
      <p className="text-muted-foreground">
        {t('courseUnknown')} {t('noPackBody')}
      </p>
      <TextButton onClick={onReload}>{t('tryAgain')}</TextButton>
    </div>
  );
}
