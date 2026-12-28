/** What the learner can do under a verdict: go on, take a slip back, write it once, take the exercise out. */
import { useEffect, useRef, type ReactNode } from 'react';
import { ArrowRight, Check, RotateCcw, Undo2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '#app/components/ui/button';
import type { Lang } from '#app/lib/lang';
import { AfterMiss, type AfterMissProps } from '../tutor/after-miss';
import { TextButton } from '../ui/text-link';
import { ActionRow, MAIN_ACTION } from './exercise/actions';
import type { Shown } from './session-state';
import { isTyped, type Task } from './task';
import { WriteOnce } from './write-once';

export interface AfterAnswerProps {
  shown: Shown;
  task: Task;
  lang: Lang;
  onNext: () => void;
  onJudge: (isRight: boolean) => void;
  onRedo: () => void;
  /** Takes the exercise or the word out of practice. Left out where nothing is recorded. */
  onRemove?: () => void;
  /** The last line for an exercise of an own course. It stands there after a right answer too. */
  ownNote?: ReactNode;
  /** After a miss, when a model is there to explain it. */
  tutor?: Pick<AfterMissProps, 'anchor' | 'who' | 'content' | 'setup' | 'canLook' | 'onTakeOut'>;
}

export function AfterAnswer({
  shown,
  task,
  lang,
  onNext,
  onJudge,
  onRedo,
  onRemove,
  ownNote,
  tutor,
}: AfterAnswerProps) {
  const { t } = useTranslation('session');
  const mainRef = useRef<HTMLButtonElement>(null);
  const { kind, feedback } = shown;
  const isMiss = kind === 'miss' || kind === 'revealed';

  const removeButton =
    kind === 'right' || onRemove === undefined ?
      null
    : <TextButton onClick={onRemove} className="text-muted-foreground">
        {t(task.kind === 'exercise' ? 'hide' : 'leaveOut')}
      </TextButton>;

  useEffect(() => {
    mainRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div>
      {kind === 'not-checked' && <p className="mt-4 font-semibold">{t('judge')}</p>}
      <ActionRow className={kind === 'not-checked' ? 'mt-3' : undefined}>
        {kind === 'not-checked' ?
          <>
            <Button ref={mainRef} type="button" className={MAIN_ACTION} onClick={() => onJudge(true)}>
              <Check aria-hidden="true" />
              {t('judgeYes')}
            </Button>
            <Button type="button" variant="outline" className="h-11" onClick={() => onJudge(false)}>
              <RotateCcw aria-hidden="true" />
              {t('judgeNo')}
            </Button>
          </>
        : <Button ref={mainRef} type="button" className={MAIN_ACTION} onClick={onNext}>
            {t('next')}
            <ArrowRight aria-hidden="true" />
          </Button>
        }
        {kind !== 'revealed' && kind !== 'right' && feedback.given !== '' && (
          <Button type="button" variant="ghost" className="h-11" onClick={onRedo}>
            <Undo2 aria-hidden="true" />
            {t('slip')}
          </Button>
        )}
      </ActionRow>
      {/* Under "Go on", which is in sight at once then, and nobody takes the empty field for the next task. */}
      {isMiss && isTyped(task) && (
        <WriteOnce answer={feedback.right} lang={lang} onDone={() => mainRef.current?.focus()} />
      )}
      {/* In a course of the learner's own the note takes the exercise out, and no other button does. */}
      {tutor !== undefined && (
        <AfterMiss {...tutor} hide={removeButton ?? ownNote}>
          {removeButton !== null && ownNote}
        </AfterMiss>
      )}
      {tutor === undefined && (
        <div className="mt-2 flex flex-wrap gap-x-6 empty:hidden">
          {removeButton}
          {ownNote}
        </div>
      )}
    </div>
  );
}
