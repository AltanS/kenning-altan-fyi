/** The wish: one field on the ink line, three rows, and then who writes it. */
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { TextButton } from '#app/components/practice/ui/text-link';
import { Button } from '#app/components/ui/button';
import { maker } from '#app/lib/own-course/client';
import { MAKE_PATH } from '#app/lib/own-course/addresses';
import { readCourseFile } from '#app/lib/own-course/course-file';
import { wishDraft, type WishDraft } from '#app/lib/own-course/wish-draft';
import type { Account } from '#app/lib/own-course/worker/protocol';
import type { MakerProblem } from '#app/lib/own-course/problem';
import type { LearnerSetup } from '#app/components/practice/learner/learner-setup';
import { MAIN_BUTTON } from './buttons';
import { InkTextarea } from './ink-textarea';
import { ModelFacts } from './model-facts';
import type { ModelChoice } from './use-choice';
import { useConnect } from './use-connect';
import { useKeep } from './use-keep';
import { usePrice } from './use-maker';
import { WhoWrites } from './who-writes';
import { faultOf, WISH_MAX, wishFrom, type WishFault } from './wish';
import { WishRows } from './wish-rows';

const EXAMPLES = ['exampleTr1', 'exampleTr2', 'exampleTr3'] as const;

export interface WishFormProps {
  draft: WishDraft;
  setup: LearnerSetup;
  account: Account;
  accountProblem: MakerProblem | null;
  choice: ModelChoice;
  /** Called when the wish has gone to the model. */
  onSent: () => void;
}

export function WishForm({ draft, setup, account, accountProblem, choice, onSent }: WishFormProps) {
  const { t } = useTranslation(['own', 'settings', 'states']);
  const fieldId = useId();
  const price = usePrice(choice.models);
  const { connect, failed, isLeaving } = useConnect({ back: MAKE_PATH, stay: choice.stay });
  const { keep, hasFailed } = useKeep(() => wishDraft.clear());
  const [fault, setFault] = useState<WishFault | 'file' | null>(null);
  const wish = wishFrom(draft, setup);

  /** True when the wish can go. */
  function check(): boolean {
    const found = faultOf(wish);
    setFault(found);
    return found === null;
  }

  function plan(): void {
    if (!account.connected || !check()) return;
    maker.send({ type: 'plan', wish, models: choice.models, limitUsd: choice.limitUsd });
    onSent();
  }

  async function openFile(file: File): Promise<void> {
    const course = readCourseFile(await file.text());
    if (course === null) {
      setFault('file');
      return;
    }
    await keep(course);
  }

  const faultText = { empty: t('wishEmpty'), long: t('wishLong', { max: WISH_MAX }), file: t('settings:importNotOurs') } as const;

  return (
    <>
      <h2 className="mt-4 text-[1.375rem] leading-snug font-semibold tracking-tight">
        <label htmlFor={fieldId}>{t('wishLabel')}</label>
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{t('wishHint')}</p>
      <InkTextarea
        id={fieldId}
        value={draft.request}
        aria-invalid={fault === 'empty' || fault === 'long'}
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
      {hasFailed && (
        <p role="alert" className="mt-2 text-sm">
          {t('states:notSaved')}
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
      <WishRows wish={wish} />
      {account.connected ? (
        <>
          <ModelFacts choice={choice} price={price} />
          <div className="mt-5 flex flex-wrap gap-2">
            <Button type="button" className={MAIN_BUTTON} onClick={plan}>
              {t('planIt')}
            </Button>
          </div>
          <p className="mt-3 max-w-[60ch] text-xs text-muted-foreground">{t('wishGoes')}</p>
        </>
      ) : (
        <WhoWrites
          price={price}
          problem={failed ?? accountProblem}
          isLeaving={isLeaving}
          onConnect={connect}
          onPaste={() => {
            if (check()) wishDraft.change({ isPasting: true });
          }}
          onFile={(file) => void openFile(file)}
        />
      )}
    </>
  );
}
