/** "Who writes it?": the two ways for a learner with no model, and the two links under them. */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { OpenCourseFile } from '#app/components/practice/own/open-course-file';
import { Button } from '#app/components/ui/button';
import { MODELS_PATH } from '#app/lib/own-course/addresses';
import { suggestedCourseUsd } from '#app/lib/own-course/listed-prices';
import { Panel } from './panel';
import { useMoney } from './use-format';

/** Both buttons are as wide as each other, so the filled one stands out by its colour and not by its text. */
const WAY_BUTTON = 'h-11 w-full px-4 sm:w-48';

function Way({ title, body, children }: { title: string; body: string | null; children: ReactNode }) {
  return (
    <div className="grid gap-x-6 gap-y-3 p-4 sm:grid-cols-[1fr_auto] sm:items-center">
      <div className="min-w-0">
        <h3 className="font-semibold">{title}</h3>
        {body !== null && <p className="mt-0.5 text-sm text-muted-foreground tabular-nums">{body}</p>}
      </div>
      {children}
    </div>
  );
}

export interface WhoWritesProps {
  /** A model is set, and its key went with the last tab. */
  isKeyGone: boolean;
  onPaste: () => void;
}

export function WhoWrites({ isKeyGone, onPaste }: WhoWritesProps) {
  const { t } = useTranslation('own');
  const money = useMoney();
  const courseUsd = suggestedCourseUsd();
  return (
    <>
      <Panel title={t('waysTitle')} note={t('waysBody')}>
        <div className="divide-y">
          <Way title={t('wayAccount')} body={courseUsd === null ? null : t('wayAccountBody', { price: money(courseUsd) })}>
            <Button asChild className={WAY_BUTTON}>
              <Link to={MODELS_PATH}>{t(isKeyGone ? 'connectAgain' : 'connectModel')}</Link>
            </Button>
          </Way>
          <Way title={t('wayChat')} body={t('wayChatBody')}>
            <Button type="button" variant="outline" className={WAY_BUTTON} onClick={onPaste}>
              {t('wayChatAction')}
            </Button>
          </Way>
        </div>
      </Panel>
      <div className="mt-3 flex flex-wrap gap-x-6">
        <Link to="/practice/shared" className="inline-flex min-h-11 items-center text-sm underline underline-offset-4 hover:no-underline">
          {t('wayOthers')}
        </Link>
        <OpenCourseFile />
      </div>
    </>
  );
}
