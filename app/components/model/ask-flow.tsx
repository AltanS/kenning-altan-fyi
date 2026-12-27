/** Everything that can stand in the open box of a question. The box and the row above it are of the screen. */
import { useTranslation } from 'react-i18next';

import { UnitRow } from '#app/components/page/unit-link';
import { useUnitTitle } from '#app/components/page/use-unit-title';
import type { Lang } from '#app/lib/lang';
import { AskField } from './ask-field';
import { AskNotice, AskProblem } from './ask-problem';
import type { AskAnchor, Exchange } from './ask-run';
import { ModelOnItsWay, NoModelLine } from './ask-waiting';
import { AskWord } from './ask-word';
import { DoneLinks, KeptLinks, ModelAnswer, Question, WritingLinks } from './model-answer';
import { whoOf } from './model-line';
import { QuietButton } from './quiet-button';
import type { Ask } from './use-ask';
import { useOfferAnswer } from './use-tutor-offer';
import { WrittenVoice } from './written-voice';

/** A miss and a week have no field: there a button is the question. */
const STANDING = {
  word: 'ask.openWord',
  sentence: 'ask.openSentence',
  rule: 'ask.openRule',
  miss: null,
  week: null,
} as const satisfies Record<AskAnchor['kind'], string | null>;

function Label({ anchor }: { anchor: AskAnchor }) {
  const { t } = useTranslation('tutor');
  if (anchor.kind === 'word') return <AskWord textKey="ask.labelWord" word={anchor.lemma} lang={anchor.lang} />;
  return anchor.kind === 'rule' ? t('ask.labelRule') : t('ask.labelSentence');
}

/** Only Translate and Saved hold the course that a row to a rule card needs, and a rule card needs no row to itself. */
const hasLinks = ({ kind }: AskAnchor): boolean => kind === 'word' || kind === 'sentence';

/** No model: the written voice alone, and one line that leads to a model. */
function WrittenAlone({ ask }: { ask: Ask }) {
  const { t } = useTranslation('tutor');
  const { isRefused, refuse } = useOfferAnswer();
  const { run, state } = ask;
  if (state.step !== 'none') return null;
  const { written } = state;
  const isEmpty = written.length === 0;
  return (
    <>
      <WrittenVoice blocks={written} lang={run.anchor.lang} hasLinks={hasLinks(run.anchor)} />
      {/* The line went away for good, but a tap is never answered with an empty box. */}
      {(!isRefused || isEmpty) && (
        <NoModelLine
          onSee={ask.openSheet}
          onRefuse={
            isRefused ? undefined : (
              () => {
                refuse();
                if (isEmpty) run.close();
              }
            )
          }
        />
      )}
      <QuietButton onClick={run.close}>{t('ask.close')}</QuietButton>
    </>
  );
}

/** Our own card is the more reliable part, above all beside a small model, so the row says whose card it is. */
function CardLink({ unitId, lang }: { unitId: string; lang: Lang }) {
  const { t } = useTranslation('tutor');
  const title = useUnitTitle(lang, unitId);
  return title === null ? null : <UnitRow unitId={unitId} title={t('ask.fromCard', { title })} />;
}

/** The rule cards that the model was told about. The screens of Practice draw them themselves, from their own course. */
function Sources({ sources, anchor }: { sources: Exchange['sources']; anchor: AskAnchor }) {
  if (!hasLinks(anchor) || sources.length === 0) return null;
  return (
    <div className="mt-2 empty:hidden">
      {sources.map(({ unitId }) => (
        <CardLink key={unitId} unitId={unitId} lang={anchor.lang} />
      ))}
    </div>
  );
}

/** The answers that the learner went on from. They stay where they stood, and the next question comes under them. */
function Earlier({ ask, titleOf }: { ask: Ask; titleOf: (question: string | null) => string | undefined }) {
  const { t } = useTranslation('tutor');
  const { anchor } = ask.run;
  return ask.state.before.map(({ id, question, sentences, mark, sources, noteId }) => (
    <div key={id} className="mb-4 border-b pb-2">
      <ModelAnswer
        lang={anchor.lang}
        question={titleOf(question)}
        sentences={sentences}
        who={mark}
        info={ask.infoOf(mark)}
        links={
          noteId === null ?
            <QuietButton onClick={() => ask.keep(id)}>{t('ask.keep')}</QuietButton>
          : <KeptLinks noteId={noteId} />
        }
        sources={<Sources sources={sources} anchor={anchor} />}
      />
    </div>
  ));
}

export function AskFlow({ ask }: { ask: Ask }) {
  const { t } = useTranslation('tutor');
  const standing = STANDING[ask.run.anchor.kind];
  // A question that was a button has its own words there, and needs no title here.
  const titleOf = (question: string | null): string | undefined =>
    question ?? (standing === null ? undefined : t(standing));
  return (
    <>
      <Earlier ask={ask} titleOf={titleOf} />
      <Now ask={ask} titleOf={titleOf} />
    </>
  );
}

function Now({ ask, titleOf }: { ask: Ask; titleOf: (question: string | null) => string | undefined }) {
  const { t } = useTranslation('tutor');
  const { run, state, arrival } = ask;
  const { anchor } = run;
  const standing = STANDING[anchor.kind];
  const more = standing === null ? undefined : () => void run.more();
  const title = (question: string | null) => {
    const text = titleOf(question);
    return text !== undefined && <Question>{text}</Question>;
  };

  switch (state.step) {
    case 'closed':
      return null;
    case 'field':
      return (
        <AskField
          label={<Label anchor={anchor} />}
          standing={standing === null ? '' : t(standing)}
          who={whoOf(state.model)}
          value={state.draft}
          onChange={run.write}
          onAsk={(question) => void run.ask(question)}
          onStanding={() => void run.ask(null)}
          onClose={run.close}
        />
      );
    case 'none':
      return <WrittenAlone ask={ask} />;
    case 'held':
      return (
        <>
          {title(state.question)}
          {arrival === null ?
            <>
              <NoModelLine onSee={ask.openSheet} />
              <QuietButton onClick={run.close}>{t('ask.close')}</QuietButton>
            </>
          : <ModelOnItsWay arrival={arrival} onPause={ask.pause} onGoOn={ask.goOn} onClose={run.close} />}
        </>
      );
    case 'writing':
      return (
        <ModelAnswer
          lang={anchor.lang}
          question={titleOf(state.question)}
          sentences={state.sentences}
          who={whoOf(state.model)}
          info={ask.infoOf(state.model)}
          isWriting
          links={<WritingLinks onStop={run.stop} />}
        />
      );
    case 'answer':
      return (
        <ModelAnswer
          lang={anchor.lang}
          question={titleOf(state.question)}
          sentences={state.sentences}
          who={state.mark}
          info={ask.infoOf(state.mark)}
          links={
            state.noteId === null ?
              <DoneLinks onKeep={() => ask.keep(state.id)} onDrop={ask.drop} onMore={more} />
            : <KeptLinks noteId={state.noteId} onMore={more} />
          }
          sources={<Sources sources={state.sources} anchor={anchor} />}
        />
      );
    case 'refused':
      return (
        <div className="grid gap-3">
          {title(state.question)}
          <WrittenVoice blocks={state.written} lang={anchor.lang} hasLinks={hasLinks(anchor)} />
          <AskNotice text={t('problem.refused')}>
            <QuietButton onClick={run.close}>{t('ask.close')}</QuietButton>
          </AskNotice>
        </div>
      );
    case 'problem':
      return (
        <div className="grid gap-1.5">
          {title(state.question)}
          <AskProblem
            problem={state.problem}
            who={whoOf(state.model)}
            onAgain={() => void run.again()}
            onClose={run.close}
            onMore={more}
          />
        </div>
      );
  }
}
