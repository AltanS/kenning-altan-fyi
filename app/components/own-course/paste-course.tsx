/** The way without an account at a provider: copy the prompt, paste the answer. */
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Copy, TriangleAlert } from 'lucide-react';

import type { LearnerSetup } from '#app/components/practice/learner/learner-setup';
import { Button } from '#app/components/ui/button';
import { Textarea } from '#app/components/ui/textarea';
import { copyText } from '#app/lib/copy-text';
import { newCourseId } from '#app/lib/own-course/assemble';
import { pastePrompt, readPasted } from '#app/lib/own-course/paste';
import { wishDraft, type WishDraft } from '#app/lib/own-course/wish-draft';
import { BUTTON, MAIN_BUTTON } from './buttons';
import { useKeep } from './use-keep';
import { wishFrom } from './wish';
import { WishLine } from './wish-line';

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[1.75rem_1fr] gap-x-3 border-b py-4">
      <span aria-hidden="true" className="text-sm leading-6 text-muted-foreground tabular-nums">
        {n}
      </span>
      <div className="min-w-0">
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
    <>
      <WishLine text={wish.request} />
      <p className="mt-6 max-w-[60ch] text-sm">{t('chatIntro')}</p>
      <ol className="mt-4 border-t">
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
                  <Check aria-hidden="true" className="size-4 text-success" />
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
            className="mt-3 max-h-64 font-mono"
            value={answer}
            onChange={(event) => setAnswer(event.target.value)}
          />
          {(fault !== null || hasFailed) && (
            <p role="alert" className="mt-2 flex items-start gap-2 text-sm">
              <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
              {hasFailed ? t('states:notSaved') : t(fault === 'part-failed' ? 'pastePoor' : 'pasteBad')}
            </p>
          )}
          <div className="mt-3 flex">
            <Button type="button" className={MAIN_BUTTON} disabled={answer.trim() === ''} onClick={() => void take()}>
              {t('pasteCheck')}
            </Button>
          </div>
        </Step>
      </ol>
      <div className="mt-5">
        <Button type="button" variant="outline" className={BUTTON} onClick={() => wishDraft.change({ isPasting: false })}>
          {t('changeWish')}
        </Button>
      </div>
    </>
  );
}
