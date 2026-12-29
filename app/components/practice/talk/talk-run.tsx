/** A talk with a model, from its first line to what can be done with it afterwards. */
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { AskNotice } from '#app/components/model/ask-problem';
import { ModelLine, whoOf } from '#app/components/model/model-line';
import { useTutorServices } from '#app/components/model/tutor-services';
import { Button } from '#app/components/ui/button';
import type { TutorDraft, TutorModel } from '#app/lib/ai/tutor/contracts';
import type { ExplainLang } from '#app/lib/lang';
import type { Scene } from '#app/lib/tutor/types';
import { cn } from '#app/lib/utils';
import { sectionPath } from '../plan/sections';
import { languageName } from '../text/language-name';
import { FOCAL_PANEL } from '../ui/panel';
import { Suggestions } from './suggestions';
import { KeepTalk, TALK_LINK, TalkEnd } from './talk-end';
import { GoalsAfter, TalkGoals } from './talk-goals';
import { SceneCard, TalkLayout } from './talk-layout';
import { TalkLineForm } from './talk-line-form';
import { TalkProblem } from './talk-problem';
import { TalkScript } from './talk-script';
import { NEEDS_OTHER_WORDS } from './talk-state';
import { useTalk, type TalkAnchor } from './use-talk';
import { useTalkEnd } from './use-talk-end';

export interface TalkRunProps {
  anchor: TalkAnchor;
  /** The talk of a page that was closed. */
  draft: TutorDraft | null;
  model: TutorModel;
  /** null in a free talk: the model is the partner, and there are no goals. */
  scene: Scene | null;
  explainIn: ExplainLang;
  onAgain: () => void;
  onNoModel: () => void;
}

export function TalkRun({ anchor, draft, model, scene, explainIn, onAgain, onNoModel }: TalkRunProps) {
  const { t, i18n } = useTranslation(['tutor', 'talk', 'explain']);
  const { tutor } = useTutorServices();
  const { state, talk, write, send, goOn, finish } = useTalk({ anchor, draft, onNoModel });
  const actions = useTalkEnd({ talk, anchor });
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const { phase, entries, problem, used } = state;
  const { lang } = anchor;
  const { family, cls } = model;
  const who = whoOf(model);
  const partner = scene?.partner.name ?? who.model;
  const language = languageName(lang, i18n.language);
  const count = entries.length;
  const isEnded = phase === 'ended';
  const needsOtherWords = problem !== null && NEEDS_OTHER_WORDS.has(problem);

  // The field, or the way on after a stop, follows the lines down the page.
  useEffect(() => {
    if (count > 1 && !isEnded) bottomRef.current?.scrollIntoView({ block: 'nearest' });
  }, [count, isEnded, state.isWaiting, problem]);

  // A phone would open its keyboard over the first line of the partner.
  useEffect(() => {
    if (phase === 'talking' && globalThis.matchMedia('(pointer: fine)').matches) {
      fieldRef.current?.focus({ preventScroll: true });
    }
  }, [phase]);

  const { better } = actions;
  if (isEnded && better instanceof Object && better.state === 'ok' && better.value.length > 0) {
    return (
      <Suggestions
        suggestions={better.value}
        lang={lang}
        who={who}
        info={tutor.infoOf({ family, cls, move: 'corrections', lang })}
        actions={actions}
      >
        <KeepTalk actions={actions} />
        <Button type="button" variant="outline" className="h-11 px-4" onClick={onAgain}>
          {t('talk:again')}
        </Button>
        <Link to={sectionPath('talk')} className={TALK_LINK}>
          {t('talk:backToPractice')}
        </Link>
      </Suggestions>
    );
  }

  const modelLine = !isEnded && (
    <ModelLine
      who={who}
      info={tutor.infoOf({ family, cls, move: scene === null ? 'talk-free' : 'talk-scene', lang })}
      group="lines"
    />
  );
  const body = (
    <>
      {count > 0 && (
        <TalkScript entries={entries} partner={partner} playedBy={who.model} lang={lang} isWaiting={state.isWaiting} />
      )}
      <div ref={bottomRef} className="scroll-mb-4">
        {phase === 'preparing' && problem === null && (
          <output className="block text-sm text-muted-foreground">{t('explain:talkLoading')}</output>
        )}
        {problem !== null && !needsOtherWords && (
          <TalkProblem problem={problem} who={who} hasLines={count > 0} onGoOn={goOn} onFinish={finish} />
        )}
        {needsOtherWords && (
          <div className="mt-6">
            <AskNotice text={t(problem === 'refused' ? 'problem.declined' : 'problem.tooLong', { model: who.model })} />
          </div>
        )}
        {phase === 'talking' && (problem === null || needsOtherWords) && (
          <TalkLineForm
            lang={lang}
            language={language}
            who={who}
            line={state.line}
            turn={{ n: Math.min(state.turns + 1, talk?.maxTurns ?? 1), total: talk?.maxTurns ?? 1 }}
            isWaiting={state.isWaiting}
            fieldRef={fieldRef}
            onWrite={write}
            onSend={send}
            onFinish={finish}
          />
        )}
      </div>
      {isEnded && (
        <TalkEnd
          count={entries.filter(({ kind }) => kind === 'learner').length}
          language={language}
          who={who}
          hasTalk={talk?.lines().some(({ who: by }) => by === 'learner') ?? false}
          actions={actions}
          onAgain={onAgain}
        >
          {scene !== null && <GoalsAfter scene={scene} used={used} explainIn={explainIn} />}
        </TalkEnd>
      )}
    </>
  );
  if (scene === null) {
    return (
      <div className={cn(FOCAL_PANEL, 'mt-4')}>
        {modelLine !== false && <div className="mb-5">{modelLine}</div>}
        {body}
      </div>
    );
  }
  return (
    <TalkLayout
      rail={
        <>
          <SceneCard setting={scene.setting[explainIn]}>{modelLine}</SceneCard>
          {!isEnded && count > 0 && (
            <TalkGoals
              scene={scene}
              used={used}
              explainIn={explainIn}
              onUse={(line) => {
                write(line);
                fieldRef.current?.focus();
              }}
            />
          )}
        </>
      }
    >
      {body}
    </TalkLayout>
  );
}
