/** "Who writes it?": the two ways for a learner with no model, and the two links under them. */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { OpenCourseFile } from '#app/components/practice/own/open-course-file';
import { Button } from '#app/components/ui/button';
import { MODELS_PATH } from '#app/lib/own-course/addresses';
import { suggestedCourseUsd } from '#app/lib/own-course/listed-prices';
import { BUTTON, MAIN_BUTTON } from './buttons';
import { useMoney } from './use-format';

function Way({ title, body, children }: { title: string; body: string | null; children: ReactNode }) {
  return (
    <div className="border-b py-4 sm:grid sm:grid-cols-[1fr_auto] sm:items-center sm:gap-x-6">
      <div>
        <p className="font-semibold">{title}</p>
        {body !== null && <p className="mt-0.5 text-sm text-muted-foreground">{body}</p>}
      </div>
      <div className="mt-3 flex sm:mt-0">{children}</div>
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
      <section className="mt-8">
        <h2 className="text-sm font-semibold">{t('waysTitle')}</h2>
        <p className="mt-1 max-w-[60ch] text-sm text-muted-foreground">{t('waysBody')}</p>
        <div className="mt-3 border-t">
          <Way title={t('wayAccount')} body={courseUsd === null ? null : t('wayAccountBody', { price: money(courseUsd) })}>
            <Button asChild className={MAIN_BUTTON}>
              <Link to={MODELS_PATH}>{t(isKeyGone ? 'connectAgain' : 'connectModel')}</Link>
            </Button>
          </Way>
          <Way title={t('wayChat')} body={t('wayChatBody')}>
            <Button type="button" variant="outline" className={`${BUTTON} max-sm:flex-1`} onClick={onPaste}>
              {t('wayChatAction')}
            </Button>
          </Way>
        </div>
      </section>
      <div className="mt-3 flex flex-wrap gap-x-6">
        <Link to="/practice/shared" className="inline-flex min-h-11 items-center text-sm underline underline-offset-4 hover:no-underline">
          {t('wayOthers')}
        </Link>
        <OpenCourseFile />
      </div>
    </>
  );
}
