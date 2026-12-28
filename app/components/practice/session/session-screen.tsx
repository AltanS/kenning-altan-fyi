import { useState } from 'react';
import { useSearchParams } from 'react-router';

import type { Lang } from '#app/lib/lang';
import { useLanguageContent } from '../content/use-language-content';
import { setupFor, type LearnerSetup } from '../learner/learner-setup';
import { useLearner } from '../learner/use-learner';
import { useUnitLang } from '../own/use-unit-lang';
import { ContentLoading } from '../ui/content-loading';
import { FOCAL_PANEL } from '../ui/panel';
import { RuledLines } from '../ui/ruled';
import { NothingHere } from './end-card';
import { backPathOf, sessionRequest } from './request';
import { SessionBar } from './session-bar';
import { SessionPage } from './session-page';

function SessionIn({ lang, setup }: { lang: Lang | null; setup: LearnerSetup }) {
  const [search, setSearch] = useSearchParams();
  const [round, setRound] = useState(0);
  const { content } = useLanguageContent(lang);
  const request = sessionRequest(search);
  const backTo = backPathOf(request);
  if (lang === null) {
    return (
      <>
        <SessionBar segments={[]} onStop={null} backTo={backTo} />
        <div className="mx-auto w-full max-w-3xl pt-6">
          <div className={FOCAL_PANEL}>
            <NothingHere request={request} />
          </div>
        </div>
      </>
    );
  }
  if (content === null) return <ContentLoading />;

  // "A few more" is a plan of its own, also after a short one or after one unit. After words it is more words.
  const again = (): void => {
    if (search.size === 0 || request.kind === 'vocab' || request.kind === 'topic')
      return setRound((count) => count + 1);
    setSearch({}, { replace: true });
  };
  return (
    <SessionPage
      key={`${round} ${search.toString()}`}
      request={request}
      content={content}
      setup={setupFor(setup, lang)}
      onAgain={again}
    />
  );
}

function UnitSession({ unitId, setup }: { unitId: string; setup: LearnerSetup }) {
  const found = useUnitLang(unitId);
  return found === null ? <ContentLoading /> : <SessionIn lang={found.lang} setup={setup} />;
}

export function SessionScreen() {
  const [search] = useSearchParams();
  const setup = useLearner();
  const request = sessionRequest(search);
  if (setup === null) return <RuledLines />;
  return request.kind === 'unit' ?
      <UnitSession key={request.unitId} unitId={request.unitId} setup={setup} />
    : <SessionIn key={setup.lang} lang={setup.lang} setup={setup} />;
}
