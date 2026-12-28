/** The model asks back, or says that this wish makes no course. Its words are data. */
import { useId, useState, type ReactNode } from 'react';
import { Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ExplainText } from '#app/components/practice/text/explain-text';
import { Button } from '#app/components/ui/button';
import { modelName } from '#app/lib/own-course/model-names';
import type { RunView } from '#app/lib/own-course/worker/protocol';
import { cn } from '#app/lib/utils';
import { BUTTON, MAIN_BUTTON } from './buttons';
import { InkTextarea } from './ink-textarea';
import { RunModels } from './model-box';
import { FOCAL_PANEL } from './panel';
import { RunFrame } from './run-frame';
import { SpentLittle } from './spent';
import { BOX, INK } from './tones';

/** What stands at the right of both. */
function Beside({ run }: { run: RunView }) {
  return (
    <>
      <RunModels models={run.models} />
      <SpentLittle run={run} />
    </>
  );
}

function Reply({ run, title, children }: { run: RunView; title: string; children: ReactNode }) {
  const { t } = useTranslation('own');
  return (
    <section className={cn('p-5 sm:p-6', FOCAL_PANEL)}>
      <h2 className="font-display text-2xl leading-tight font-semibold tracking-tight text-balance">{title}</h2>
      <div className={cn('mt-4 rounded-xl p-4', BOX.hint)}>
        <p className={cn('flex items-center gap-1.5 text-xs font-medium', INK.hint)}>
          <Sparkles aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="min-w-0 break-words">{t('modelSays', { model: modelName(run.models.advanced.model) })}</span>
        </p>
        <p className="mt-1.5 max-w-[60ch] text-lg leading-snug break-words">
          <ExplainText text={run.reply ?? ''} lang={run.wish.lang} />
        </p>
      </div>
      {children}
    </section>
  );
}

export function QuestionView({ run, onAnswer, onChange }: { run: RunView; onAnswer: (answer: string) => void; onChange: () => void }) {
  const { t } = useTranslation('own');
  const [own, setOwn] = useState('');
  const fieldId = useId();
  const choices = run.plan?.choices ?? [];
  const send = (): void => {
    if (own.trim() !== '') onAnswer(own.trim());
  };
  return (
    <RunFrame run={run} aside={<Beside run={run} />}>
      <Reply run={run} title={t('askTitle')}>
        {choices.length > 0 && (
          <div className="mt-4 grid gap-2">
            {choices.map((choice) => (
              <button
                key={choice}
                type="button"
                className="flex min-h-13 w-full items-center rounded-lg border bg-card px-4 py-2 text-left shadow-xs transition-colors outline-none hover:border-target-border hover:bg-target-subtle focus-visible:ring-[3px] focus-visible:ring-ring/50"
                onClick={() => onAnswer(choice)}
              >
                {choice}
              </button>
            ))}
          </div>
        )}
        <div className="mt-6">
          <label htmlFor={fieldId} className="text-sm font-medium">
            {t('askOwn')}
          </label>
          <InkTextarea id={fieldId} value={own} onChange={(event) => setOwn(event.target.value)} onEnter={send} />
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button type="button" className={MAIN_BUTTON} disabled={own.trim() === ''} onClick={send}>
            {t('askSend')}
          </Button>
          <Button type="button" variant="outline" className={BUTTON} onClick={onChange}>
            {t('changeWish')}
          </Button>
        </div>
      </Reply>
    </RunFrame>
  );
}

export function RefusedView({ run, onChange }: { run: RunView; onChange: () => void }) {
  const { t } = useTranslation('own');
  return (
    <RunFrame run={run} aside={<Beside run={run} />}>
      <Reply run={run} title={t('noTitle')}>
        <div className="mt-5 flex">
          <Button type="button" className={MAIN_BUTTON} onClick={onChange}>
            {t('changeWish')}
          </Button>
        </div>
      </Reply>
    </RunFrame>
  );
}
