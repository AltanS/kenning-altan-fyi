/** The wish: one field on the ink line, the shape of the course, and then who writes it. */
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { OpenCourseFile } from '#app/components/practice/own/open-course-file';
import { Button } from '#app/components/ui/button';
import { maker } from '#app/lib/own-course/client';
import type { CourseModels } from '#app/lib/own-course/course-models';
import { usualParts } from '#app/lib/own-course/estimate';
import { wishDraft, type WishDraft } from '#app/lib/own-course/wish-draft';
import type { LearnerSetup } from '#app/components/practice/learner/learner-setup';
import { MAIN_BUTTON } from './buttons';
import { FaultLine } from './fault-line';
import { InkTextarea } from './ink-textarea';
import { ModelFacts } from './model-facts';
import { ModelNotes } from './model-notes';
import { WhoWrites } from './who-writes';
import { faultOf, WISH_MAX, wishFrom, type WishFault } from './wish';
import { WishGoes } from './wish-goes';
import { WishRows } from './wish-rows';

const EXAMPLES = ['exampleTr1', 'exampleTr2', 'exampleTr3'] as const;

function Examples({ onPick }: { onPick: (wish: string) => void }) {
  const { t } = useTranslation('own');
  const labelId = useId();
  return (
    <div className="mt-4">
      <p id={labelId} className="text-xs text-muted-foreground">
        {t('examples')}
      </p>
      <ul aria-labelledby={labelId} className="mt-1.5 flex flex-wrap gap-2">
        {EXAMPLES.map((key) => (
          <li key={key}>
            <button
              type="button"
              className="min-h-11 rounded-full border bg-background px-4 text-left text-sm transition-colors outline-none hover:border-brand-ink/40 hover:bg-primary/5 focus-visible:ring-[3px] focus-visible:ring-ring/50"
              onClick={() => onPick(t(key))}
            >
              {t(key)}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface WishFormProps {
  draft: WishDraft;
  setup: LearnerSetup;
  models: CourseModels;
  /** Called when the wish has gone to the model. */
  onSent: () => void;
}

export function WishForm({ draft, setup, models, onSent }: WishFormProps) {
  const { t } = useTranslation('own');
  const fieldId = useId();
  const [hintId, faultId] = [`${fieldId}hint`, `${fieldId}fault`];
  const [fault, setFault] = useState<WishFault | null>(null);
  const wish = wishFrom(draft, setup);
  const size = draft.size ?? 'course';
  const chosen = models.reach === 'ready' ? models.chosen : null;

  /** True when the wish can go. */
  function check(): boolean {
    const found = faultOf(wish);
    setFault(found);
    return found === null;
  }

  function plan(): void {
    if (chosen === null || !check()) return;
    maker.send({ type: 'plan', wish, models: chosen, limitUsd: models.limitUsd, size });
    onSent();
  }

  function write(request: string): void {
    setFault(null);
    wishDraft.change({ request });
  }

  const faultText = { empty: t('wishEmpty'), long: t('wishLong', { max: WISH_MAX }) } as const;

  return (
    <>
      <section className="mt-6">
        <h2 className="font-display text-2xl leading-tight font-semibold tracking-tight text-balance">
          <label htmlFor={fieldId}>{t('wishLabel')}</label>
        </h2>
        <p id={hintId} className="mt-1.5 max-w-[60ch] text-sm text-muted-foreground">
          {t('wishHint')}
        </p>
        <InkTextarea
          id={fieldId}
          value={draft.request}
          aria-invalid={fault !== null}
          aria-describedby={fault === null ? hintId : faultId}
          onChange={(event) => write(event.target.value)}
          onEnter={plan}
        />
        {fault !== null && <FaultLine id={faultId}>{faultText[fault]}</FaultLine>}
        {draft.request === '' && wish.lang === 'tr' && <Examples onPick={write} />}
      </section>
      <WishRows wish={wish} size={draft.size} />
      {chosen !== null ? (
        <>
          <ModelFacts models={models} chosen={chosen} size={size}>
            <ModelNotes models={models} parts={usualParts(size)} />
          </ModelFacts>
          <div className="mt-5 flex">
            <Button type="button" className={MAIN_BUTTON} onClick={plan}>
              {t('planIt')}
            </Button>
          </div>
          <WishGoes chosen={chosen} connections={models.connections} />
          <div className="mt-6 border-t pt-2">
            <OpenCourseFile />
          </div>
        </>
      ) : (
        <WhoWrites
          isKeyGone={models.reach === 'needs-key'}
          onPaste={() => {
            if (check()) wishDraft.change({ isPasting: true });
          }}
        />
      )}
    </>
  );
}
