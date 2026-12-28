/** "Who writes it?": the two ways for a learner with no model, and the two links under them. */
import type { ReactNode } from 'react';
import { ClipboardCopy, Sparkles, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { OpenCourseFile } from '#app/components/practice/own/open-course-file';
import { Button } from '#app/components/ui/button';
import { MODELS_PATH } from '#app/lib/own-course/addresses';
import { suggestedCourseUsd } from '#app/lib/own-course/listed-prices';
import { cn } from '#app/lib/utils';
import { Panel } from './panel';
import { BOX, INK } from './tones';
import { useMoney } from './use-format';

/** Both buttons are as wide as each other, so the filled one stands out by its colour and not by its text. */
const WAY_BUTTON = 'h-11 w-full px-4 sm:max-lg:w-48';

/** In the narrow column of a wide screen the button stands below, as on a phone. */
function Way({ icon: Icon, title, body, children }: { icon: LucideIcon; title: string; body: string; children: ReactNode }) {
  return (
    <div className="grid gap-x-6 gap-y-3 p-4 sm:max-lg:grid-cols-[1fr_auto] sm:max-lg:items-center">
      <div className="flex min-w-0 gap-3">
        <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg', BOX.hint, INK.hint)}>
          <Icon aria-hidden="true" className="size-4.5" />
        </span>
        <div className="min-w-0">
          <h3 className="font-semibold">{title}</h3>
          <p className="mt-0.5 text-sm text-muted-foreground tabular-nums">{body}</p>
        </div>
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
  const price = courseUsd === null ? '' : ' ' + t('wayAccountPrice', { price: money(courseUsd) });
  return (
    <>
      <Panel title={t('waysTitle')} note={t('waysBody')}>
        <div className="divide-y">
          <Way icon={Sparkles} title={t('wayAccount')} body={t('wayAccountBody') + price}>
            <Button asChild className={WAY_BUTTON}>
              <Link to={MODELS_PATH}>{t(isKeyGone ? 'connectAgain' : 'connectModel')}</Link>
            </Button>
          </Way>
          <Way icon={ClipboardCopy} title={t('wayChat')} body={t('wayChatBody')}>
            <Button type="button" variant="outline" className={WAY_BUTTON} onClick={onPaste}>
              {t('wayChatAction')}
            </Button>
          </Way>
        </div>
      </Panel>
      <div className="flex flex-wrap gap-x-6 px-1">
        <Link to="/practice/shared" className="inline-flex min-h-11 items-center text-sm underline underline-offset-4 hover:no-underline">
          {t('wayOthers')}
        </Link>
        <OpenCourseFile />
      </div>
    </>
  );
}
