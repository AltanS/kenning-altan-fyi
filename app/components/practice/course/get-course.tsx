/** The button that brings a course to this device, with its progress in it. The course comes without it, if it can. */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '#app/components/ui/button';
import type { Lang } from '#app/lib/lang';
import { reportError } from '#app/lib/report-error';
import { cn } from '#app/lib/utils';
import { useContentSource } from '../content/content-context';

type Download = { state: 'idle' } | { state: 'running'; percent: number } | { state: 'failed' };

export type GetWay =
  /** The reader saves data, so the button says what it costs. */
  | { kind: 'ask'; bytes: number }
  /** It did not come by itself. */
  | { kind: 'retry' }
  /** It is here and cannot be read. */
  | { kind: 'replace' };

/** At least 0.1, so that a small pack never reads "0 MB". */
const megabytes = (bytes: number): number => Math.max(0.1, Math.round(bytes / 100_000) / 10);

function useLabel(way: GetWay): string {
  const { t, i18n } = useTranslation('practice');
  const { t: tCommon } = useTranslation('common');
  switch (way.kind) {
    case 'ask':
      return t('getCourse', { size: tCommon('common.mb', { n: megabytes(way.bytes).toLocaleString(i18n.language) }) });
    case 'retry':
      return t('tryAgain');
    case 'replace':
      return t('getCourseAgain');
  }
}

export interface GetCourseProps {
  lang: Lang;
  way: GetWay;
  isMain: boolean;
  onReady: () => void;
}

export function GetCourse({ lang, way, isMain, onReady }: GetCourseProps) {
  const { t } = useTranslation('practice');
  const source = useContentSource();
  const label = useLabel(way);
  const [download, setDownload] = useState<Download>({ state: 'idle' });

  const start = async (): Promise<void> => {
    setDownload({ state: 'running', percent: 0 });
    const get = way.kind === 'replace' ? source.getCourseAgain : source.getCourse;
    try {
      await get(lang, (received, total) =>
        setDownload({ state: 'running', percent: total === 0 ? 0 : Math.round((received / total) * 100) }),
      );
      setDownload({ state: 'idle' });
      onReady();
    } catch (error) {
      reportError(error, { operation: 'get-course', lang });
      setDownload({ state: 'failed' });
    }
  };

  return (
    <div className={cn(isMain && 'max-sm:w-full')}>
      <Button
        type="button"
        variant={isMain ? 'default' : 'outline'}
        pending={download.state === 'running'}
        className={cn('tabular-nums', isMain ? 'h-12 px-5 text-base max-sm:w-full' : 'h-11 px-4')}
        onClick={() => void start()}
      >
        {download.state === 'running' ? t('gettingCourse', { percent: download.percent }) : label}
      </Button>
      <div aria-live="polite">{download.state === 'failed' && <p className="mt-2 text-sm">{t('getFailed')}</p>}</div>
    </div>
  );
}
