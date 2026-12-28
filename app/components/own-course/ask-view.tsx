/** The model asks back, or says that this wish makes no course. Its words are data. */
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { ExplainText } from '#app/components/practice/text/explain-text';
import { Button } from '#app/components/ui/button';
import { modelName } from '#app/lib/own-course/model-names';
import type { RunView } from '#app/lib/own-course/worker/protocol';
import { BUTTON, MAIN_BUTTON } from './buttons';
import { InkTextarea } from './ink-textarea';
import { Panel } from './panel';
import { SpentLittle } from './spent';
import { WishLine } from './wish-line';

function Reply({ run, title, children }: { run: RunView; title: string; children?: ReactNode }) {
  const { t } = useTranslation('own');
  return (
    <Panel title={title}>
      <div className="p-4">
        <p className="max-w-[60ch] text-lg leading-snug break-words">
          <ExplainText text={run.reply ?? ''} lang={run.wish.lang} />
        </p>
        <p className="mt-1.5 text-xs text-muted-foreground">{t('modelSays', { model: modelName(run.models.advanced.model) })}</p>
        {children}
      </div>
    </Panel>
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
    <>
      <WishLine text={run.wish.request} />
      <Reply run={run} title={t('askTitle')}>
        {choices.length > 0 && (
          <div className="mt-4 grid gap-2">
            {choices.map((choice) => (
              <button
                key={choice}
                type="button"
                className="flex min-h-13 w-full items-center rounded-md border bg-background px-4 py-2 text-left transition-colors outline-none hover:border-brand-ink/40 hover:bg-primary/5 focus-visible:ring-[3px] focus-visible:ring-ring/50"
                onClick={() => onAnswer(choice)}
              >
                {choice}
              </button>
            ))}
          </div>
        )}
      </Reply>
      <div className="mt-6">
        <label htmlFor={fieldId} className="text-sm">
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
      <SpentLittle run={run} />
    </>
  );
}

export function RefusedView({ run, onChange }: { run: RunView; onChange: () => void }) {
  const { t } = useTranslation('own');
  return (
    <>
      <WishLine text={run.wish.request} />
      <Reply run={run} title={t('noTitle')} />
      <div className="mt-5 flex">
        <Button type="button" className={MAIN_BUTTON} onClick={onChange}>
          {t('changeWish')}
        </Button>
      </div>
      <SpentLittle run={run} />
    </>
  );
}
