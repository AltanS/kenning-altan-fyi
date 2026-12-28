/** The way without an account at a provider: copy the prompt, paste the answer. */
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CircleCheck, Copy } from 'lucide-react';

import type { LearnerSetup } from '#app/components/practice/learner/learner-setup';
import { Button } from '#app/components/ui/button';
import { Textarea } from '#app/components/ui/textarea';
import { copyText } from '#app/lib/copy-text';
import { newCourseId } from '#app/lib/own-course/assemble';
import { pastePrompt, readPasted } from '#app/lib/own-course/paste';
import { wishDraft, type WishDraft } from '#app/lib/own-course/wish-draft';
import { cn } from '#app/lib/utils';
import { BUTTON, MAIN_BUTTON } from './buttons';
import { FaultLine } from './fault-line';
import { PANEL } from './panel';
import { BOX, INK } from './tones';
import { useKeep } from './use-keep';
import { wishFrom } from './wish';
import { WishLine } from './wish-line';

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className={cn('flex gap-3 p-4 sm:p-5', PANEL)}>
      <span aria-hidden="true" className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg text-sm font-semibold tabular-nums', BOX.target, INK.target)}>
        {n}
      </span>
      <div className="min-w-0 flex-1 pt-1">
        <p className="font-semibold">{title}</p>
        {children}
      </div>
    </li>
  );
}

const newId = (): string => newCourseId(() => (crypto.getRandomValues(new Uint32Array(1))[0] ?? 0) / 2 ** 32);

export function PasteCourse({ draft, setup }: { draft: WishDraft; setup: LearnerSetup }) {
  const { t } = useTranslation(['own', 'states']);
  const { keep, hasFailed } = useKeep(() => wishDraft.clear());
  const [answer, setAnswer] = useState('');
  const [isCopied, setIsCopied] = useState(false);
  const [fault, setFault] = useState<'unreadable' | 'part-failed' | null>(null);
  const wish = wishFrom(draft, setup);

  async function take(): Promise<void> {
    const read = readPasted(answer, { wish, courseId: newId(), day: new Date().toISOString().slice(0, 10) });
    if (!read.ok) {
      setFault(read.problem);
      return;
    }
    setFault(null);
    await keep(read.course);
  }

  return (
    <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-5">
      <WishLine text={wish.request} />
      <p className="max-w-[60ch] text-sm">{t('chatIntro')}</p>
      {/* The two steps stand side by side where there is room, in the order in which they are done. */}
      <ol className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2">
        <Step n={1} title={t('chatStepCopy')}>
          <p className="mt-1 max-w-[60ch] text-sm text-muted-foreground">{t('chatParts')}</p>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button type="button" variant="outline" className={BUTTON} onClick={() => void copyText(pastePrompt(wish)).then(setIsCopied)}>
              <Copy aria-hidden="true" />
              {t('copyPrompt')}
            </Button>
            <output className="inline-flex items-center gap-1.5 text-sm">
              {isCopied && (
                <>
                  <CircleCheck aria-hidden="true" className={cn('size-4 shrink-0', INK.success)} />
                  {t('copied')}
                </>
              )}
            </output>
          </div>
        </Step>
        <Step n={2} title={t('chatStepPaste')}>
          <Textarea
            aria-label={t('pasteLabel')}
            aria-invalid={fault !== null}
            className="mt-3 max-h-64 bg-background font-mono"
            value={answer}
            onChange={(event) => setAnswer(event.target.value)}
          />
          {(fault !== null || hasFailed) && (
            <FaultLine>{hasFailed ? t('states:notSaved') : t(fault === 'part-failed' ? 'pastePoor' : 'pasteBad')}</FaultLine>
          )}
          <div className="mt-3 flex">
            <Button type="button" className={MAIN_BUTTON} disabled={answer.trim() === ''} onClick={() => void take()}>
              {t('pasteCheck')}
            </Button>
          </div>
        </Step>
      </ol>
      <div>
        <Button type="button" variant="outline" className={BUTTON} onClick={() => wishDraft.change({ isPasting: false })}>
          {t('changeWish')}
        </Button>
      </div>
    </div>
  );
}
