import { useState } from 'react';
import { useSearchParams } from 'react-router';

import { useLanguageContent } from '../content/use-language-content';
import { langOfUnit } from '../course/unit-lang';
import { setupFor, type LearnerSetup } from '../learner/learner-setup';
import { useLearner } from '../learner/use-learner';
import { ContentLoading } from '../ui/content-loading';
import { RuledLines } from '../ui/ruled';
import { NothingHere } from './end-card';
import { SessionBar } from './session-bar';
import { SessionPage } from './session-page';
import type { SessionRequest } from './start-session';

/** `?unit=` practises one unit, `?plan=short` is "Only 3 minutes today", and without either it is the plan. */
export function sessionRequest(search: URLSearchParams): SessionRequest {
  const unitId = search.get('unit');
  if (unitId !== null && unitId !== '') return { kind: 'unit', unitId };
  return { kind: 'plan', isShort: search.get('plan') === 'short' };
}

function SessionOf({ setup }: { setup: LearnerSetup }) {
  const [search, setSearch] = useSearchParams();
  const [round, setRound] = useState(0);
  const request = sessionRequest(search);
  const lang = request.kind === 'unit' ? langOfUnit(request.unitId) : setup.lang;
  const { content } = useLanguageContent(lang);
  if (lang === null) {
    return (
      <>
        <SessionBar done={0} total={0} onStop={null} />
        <div className="mx-auto w-full max-w-[44rem] pt-6">
          <NothingHere />
        </div>
      </>
    );
  }
  if (content === null) return <ContentLoading />;

  // "A few more" is a plan of its own, also after a short one or after one unit.
  const again = (): void => {
    if (search.size === 0) return setRound((count) => count + 1);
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

export function SessionScreen() {
  const setup = useLearner();
  return setup === null ? <RuledLines /> : <SessionOf key={setup.lang} setup={setup} />;
}
