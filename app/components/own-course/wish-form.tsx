/** The wish: one field on the ink line, three rows, and then who writes it. */
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { OpenCourseFile } from '#app/components/practice/own/open-course-file';
import { TextButton } from '#app/components/practice/ui/text-link';
import { Button } from '#app/components/ui/button';
import { maker } from '#app/lib/own-course/client';
import type { CourseModels } from '#app/lib/own-course/course-models';
import { usualParts } from '#app/lib/own-course/estimate';
import { wishDraft, type WishDraft } from '#app/lib/own-course/wish-draft';
import type { LearnerSetup } from '#app/components/practice/learner/learner-setup';
import { MAIN_BUTTON } from './buttons';
import { InkTextarea } from './ink-textarea';
import { ModelFacts } from './model-facts';
import { ModelNotes } from './model-notes';
import { WhoWrites } from './who-writes';
import { faultOf, WISH_MAX, wishFrom, type WishFault } from './wish';
import { WishGoes } from './wish-goes';
import { WishRows } from './wish-rows';

const EXAMPLES = ['exampleTr1', 'exampleTr2', 'exampleTr3'] as const;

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

  const faultText = { empty: t('wishEmpty'), long: t('wishLong', { max: WISH_MAX }) } as const;

  return (
    <>
      <h2 className="mt-4 text-[1.375rem] leading-snug font-semibold tracking-tight">
        <label htmlFor={fieldId}>{t('wishLabel')}</label>
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{t('wishHint')}</p>
      <InkTextarea
        id={fieldId}
        value={draft.request}
        aria-invalid={fault !== null}
        onChange={(event) => {
          setFault(null);
          wishDraft.change({ request: event.target.value });
        }}
        onEnter={plan}
      />
      {fault !== null && (
        <p role="alert" className="mt-2 text-sm">
          {faultText[fault]}
        </p>
      )}
      {draft.request === '' && wish.lang === 'tr' && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4">
          <span className="text-xs text-muted-foreground">{t('examples')}</span>
          {EXAMPLES.map((key) => (
            <TextButton key={key} onClick={() => wishDraft.change({ request: t(key) })}>
              {t(key)}
            </TextButton>
          ))}
        </div>
      )}
      <WishRows wish={wish} size={draft.size} />
      {chosen !== null ? (
        <>
          <ModelFacts models={models} chosen={chosen} size={size} />
          <ModelNotes models={models} parts={usualParts(size)} />
          <div className="mt-5 flex flex-wrap gap-2">
            <Button type="button" className={MAIN_BUTTON} onClick={plan}>
              {t('planIt')}
            </Button>
          </div>
          <WishGoes chosen={chosen} connections={models.connections} />
          <div className="mt-3">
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
