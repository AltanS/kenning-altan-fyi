/** A talk without a scene. The learner says what it is about, or leaves that to the model. */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router';

import { whoOf } from '#app/components/model/model-line';
import { useTutorServices } from '#app/components/model/tutor-services';
import { Button } from '#app/components/ui/button';
import type { ExplainLang, Lang } from '#app/lib/lang';
import { cn } from '#app/lib/utils';
import { useLearner } from '../learner/use-learner';
import { sectionPath } from '../plan/sections';
import { languageName } from '../text/language-name';
import { PageTitle } from '../ui/page-title';
import { FOCAL_PANEL } from '../ui/panel';
import { RuledLines } from '../ui/ruled';
import { FreeStart } from './free-start';
import { TalkRun } from './talk-run';
import { useTalkPage } from './use-talk-page';

/** Somebody has opened the address, or taken the model away. The list of talks leads to the same sheet. */
function NeedsModel() {
  const { t } = useTranslation('tutor');
  const { FirstModelSheet } = useTutorServices();
  const [isOpen, setOpen] = useState(false);
  return (
    <div className={cn(FOCAL_PANEL, 'mt-4')}>
      <p className="max-w-[60ch] text-lg leading-snug font-semibold">{t('talk.freeNeeds')}</p>
      <Button type="button" className="mt-5 h-11 px-4" onClick={() => setOpen(true)}>
        {t('ask.noneAction')}
      </Button>
      <FirstModelSheet isOpen={isOpen} onClose={() => setOpen(false)} />
    </div>
  );
}

function FreeTalk({ lang, explainIn }: { lang: Lang; explainIn: ExplainLang }) {
  const { t, i18n } = useTranslation(['tutor', 'talk']);
  const { tutor } = useTutorServices();
  const page = useTalkPage((anchor) => anchor.kind === 'free' && anchor.lang === lang);
  const { model, talk } = page;
  const topic = talk?.anchor.kind === 'free' ? talk.anchor.topic : null;
  const isReady = model !== undefined && talk !== undefined;
  return (
    <>
      <PageTitle backTo={sectionPath('talk')} backLabel={t('talk:back')} writtenIn={topic === null ? undefined : null}>
        {topic ?? t('tutor:talk.free')}
      </PageTitle>
      {!isReady && <RuledLines />}
      {isReady && talk === null && model === null && <NeedsModel />}
      {isReady && talk === null && model !== null && (
        <div className={cn(FOCAL_PANEL, 'mt-4')}>
          <FreeStart
            language={languageName(lang, i18n.language)}
            who={whoOf(model)}
            info={tutor.infoOf({ family: model.family, cls: model.cls, move: 'talk-free', lang })}
            onStart={(chosen) => page.start({ kind: 'free', lang, topic: chosen })}
          />
        </div>
      )}
      {isReady && talk !== null && (
        <TalkRun
          key={talk.round}
          anchor={talk.anchor}
          draft={talk.draft}
          model={talk.model}
          scene={null}
          explainIn={explainIn}
          onAgain={() => page.start(talk.anchor)}
          onNoModel={page.leave}
        />
      )}
    </>
  );
}

export function FreeTalkScreen() {
  const setup = useLearner();
  // Practice asks for the language first.
  if (setup !== null && setup.lang === null) return <Navigate to="/practice" replace />;
  return (
    <div className="mx-auto w-full max-w-3xl">
      {setup === null && <RuledLines />}
      {setup !== null && setup.lang !== null && (
        <FreeTalk key={setup.lang} lang={setup.lang} explainIn={setup.explainIn} />
      )}
    </div>
  );
}
