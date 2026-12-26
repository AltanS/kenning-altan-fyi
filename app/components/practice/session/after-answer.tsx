/** What the learner can do under a verdict: write it once, go on, take a slip back, take the exercise out. */
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Undo2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '#app/components/ui/button';
import type { Lang } from '#app/lib/lang';
import { normalise } from '#app/lib/tutor/check/normalise';
import { TextButton } from '../ui/text-link';
import { ActionRow, MAIN_ACTION } from './exercise/actions';
import { InkField } from './exercise/ink-field';
import { LetterKeys, type Field } from './exercise/letter-keys';
import type { Shown } from './session-state';
import type { Task } from './task';

function WriteOnce({ answer, lang, onWritten }: { answer: string; lang: Lang; onWritten: () => void }) {
  const { t } = useTranslation('session');
  const [text, setText] = useState('');
  const fieldRef = useRef<Field | null>(null);
  const labelId = useId();

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (normalise(text, lang) === normalise(answer, lang)) return onWritten();
    fieldRef.current?.select();
  };

  return (
    <form noValidate onSubmit={submit} className="mt-5 rounded-lg bg-muted p-4">
      <p id={labelId} className="text-sm">
        {t('writeOnce')}
      </p>
      <InkField
        kind="line"
        lang={lang}
        value={text}
        onChange={setText}
        isLocked={false}
        fieldRef={fieldRef}
        describedBy={labelId}
      />
      <LetterKeys lang={lang} fieldRef={fieldRef} onChange={setText} />
    </form>
  );
}

const canWriteOnce = (task: Task): boolean =>
  task.kind === 'recall' || (task.kind === 'exercise' && task.item.type !== 'choose' && task.item.type !== 'order');

export interface AfterAnswerProps {
  shown: Shown;
  task: Task;
  lang: Lang;
  onNext: () => void;
  onJudge: (isRight: boolean) => void;
  onRedo: () => void;
  /** Takes the exercise or the word out of practice. Left out where nothing is recorded. */
  onRemove?: () => void;
}

export function AfterAnswer({ shown, task, lang, onNext, onJudge, onRedo, onRemove }: AfterAnswerProps) {
  const { t } = useTranslation('session');
  const mainRef = useRef<HTMLButtonElement>(null);
  const { kind, feedback } = shown;
  const isMiss = kind === 'miss' || kind === 'revealed';

  useEffect(() => {
    mainRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div>
      {isMiss && canWriteOnce(task) && (
        <WriteOnce answer={feedback.right} lang={lang} onWritten={() => mainRef.current?.focus()} />
      )}
      {kind === 'not-checked' && <p className="mt-5 font-semibold">{t('judge')}</p>}
      <ActionRow>
        {kind === 'not-checked' ?
          <>
            <Button ref={mainRef} type="button" className={MAIN_ACTION} onClick={() => onJudge(true)}>
              {t('judgeYes')}
            </Button>
            <Button type="button" variant="outline" className="h-11" onClick={() => onJudge(false)}>
              {t('judgeNo')}
            </Button>
          </>
        : <Button ref={mainRef} type="button" className={MAIN_ACTION} onClick={onNext}>
            {t('next')}
          </Button>
        }
        {kind !== 'revealed' && kind !== 'right' && feedback.given !== '' && (
          <Button type="button" variant="ghost" className="h-11" onClick={onRedo}>
            <Undo2 aria-hidden="true" />
            {t('slip')}
          </Button>
        )}
      </ActionRow>
      {kind !== 'right' && onRemove !== undefined && (
        <TextButton onClick={onRemove}>{t(task.kind === 'exercise' ? 'hide' : 'leaveOut')}</TextButton>
      )}
    </div>
  );
}
