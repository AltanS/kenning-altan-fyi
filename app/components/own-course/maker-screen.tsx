/** /practice/own/new: one page from the wish to the course. The run of the maker says what it shows. */
import { useEffect, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';

import { useLearner } from '#app/components/practice/learner/use-learner';
import { ModelNoLimit } from '#app/components/settings/model-no-limit';
import { ContentLoading } from '#app/components/practice/ui/content-loading';
import { PageTitle } from '#app/components/practice/ui/page-title';
import { MAKE_PATH, readNewIntent } from '#app/lib/own-course/addresses';
import { maker } from '#app/lib/own-course/client';
import { screenOf, showsNoLimit } from '#app/lib/own-course/maker-screen-of';
import { EMPTY_DRAFT, wishDraft } from '#app/lib/own-course/wish-draft';
import type { RunView } from '#app/lib/own-course/worker/protocol';
import { QuestionView, RefusedView } from './ask-view';
import { OpenRun } from './open-run';
import { PasteCourse } from './paste-course';
import { PlanView } from './plan-view';
import { PlanningView } from './planning-view';
import { SavingView } from './saving-view';
import { useChoice, type ModelChoice } from './use-choice';
import { useConnect } from './use-connect';
import { useMaker } from './use-maker';
import { WishForm } from './wish-form';
import { AccountFault } from './account-fault';
import { WritingView } from './writing-view';

const discard = (): void => maker.send({ type: 'discard' });

/** Back to the form, with the wish of the run in the field. */
function changeWish({ wish }: RunView): void {
  const { request, lang, explainIn, level } = wish;
  wishDraft.change({ request, lang, explainIn, level, isPasting: false });
  discard();
}

function PlanOfRun({ run, choice, isConnected }: { run: RunView; choice: ModelChoice; isConnected: boolean }) {
  const { connect, failed } = useConnect({ back: MAKE_PATH, stay: choice.stay });
  return (
    <>
      <PlanView
        run={run}
        isConnected={isConnected}
        onWrite={() => maker.send({ type: 'go', models: choice.models, limitUsd: Math.max(run.limitUsd, choice.limitUsd) })}
        onConnect={connect}
        onChange={() => changeWish(run)}
        onDelete={() => {
          discard();
          wishDraft.clear();
        }}
      />
      <AccountFault problem={failed} />
    </>
  );
}

function Body() {
  const setup = useLearner();
  const choice = useChoice();
  const { account, run, isRunKnown, accountProblem, isGoPending } = useMaker();
  const draft = useSyncExternalStore(wishDraft.subscribe, wishDraft.read, () => EMPTY_DRAFT);
  const navigate = useNavigate();
  const { hash } = useLocation();
  const intent = readNewIntent(hash);
  const brought = intent?.wish ?? null;
  const broughtLang = intent?.lang ?? null;

  // A looked-up word brings its wish in the address. It moves into the field once.
  useEffect(() => {
    if (brought === null) return;
    wishDraft.change({ request: brought, lang: broughtLang, explainIn: null, isPasting: false });
    void navigate(`${MAKE_PATH}#new=1`, { replace: true });
  }, [brought, broughtLang, navigate]);

  if (setup === null || choice === null || account === null) return <ContentLoading />;
  const screen = screenOf({ isReady: isRunKnown, run, wantsNew: intent !== null, isPasting: draft.isPasting && !account.connected });
  const dropIntent = (): void => void navigate(MAKE_PATH, { replace: true });

  const warning = account.connected && account.warning !== null && showsNoLimit(screen) && (
    <div className="mt-4">
      <ModelNoLimit
        limitUsd={Math.max(choice.limitUsd, run?.limitUsd ?? 0)}
        back={MAKE_PATH}
        stay={choice.stay}
        canConnect={run?.status !== 'making' && !isGoPending}
      />
    </div>
  );

  if (screen === 'wish') {
    return (
      <>
        {warning}
        <WishForm
          draft={draft}
          setup={setup}
          account={account}
          accountProblem={accountProblem}
          choice={choice}
          onSent={dropIntent}
        />
      </>
    );
  }
  if (screen === 'paste') return <PasteCourse draft={draft} setup={setup} />;
  if (run === null || screen === 'loading') return <ContentLoading />;
  return (
    <>
      {warning}
      {viewOfRun()}
    </>
  );

  function viewOfRun() {
    if (run === null || account === null || choice === null) return null;
    switch (screen) {
    case 'open-run':
      return <OpenRun run={run} onGoOn={dropIntent} onRemove={discard} />;
    case 'planning':
      return <PlanningView request={run.wish.request} onCancel={() => changeWish(run)} />;
    case 'question':
      return (
        <QuestionView
          run={run}
          onAnswer={(answer) =>
            maker.send({
              type: 'plan',
              wish: { ...run.wish, asked: { question: run.reply ?? '', answer } },
              models: choice.models,
              limitUsd: choice.limitUsd,
            })
          }
          onChange={() => changeWish(run)}
        />
      );
    case 'refused':
      return <RefusedView run={run} onChange={() => changeWish(run)} />;
    case 'plan':
      return <PlanOfRun run={run} choice={choice} isConnected={account.connected} />;
    case 'writing':
      return (
        <WritingView run={run} account={account} accountProblem={accountProblem} choice={choice} onChange={() => changeWish(run)} />
      );
    case 'saving':
      return <SavingView run={run} />;
    }
  }
}

export function MakerScreen() {
  const { t } = useTranslation(['own', 'common']);
  const isRewrite = (useMaker().run?.rewrite ?? null) !== null;
  return (
    <div className="mx-auto w-full max-w-[42rem]">
      <PageTitle backTo="/practice" backLabel={t('common:nav.back')}>
        {t(isRewrite ? 'again' : 'make')}
      </PageTitle>
      <Body />
    </div>
  );
}
