/** The line that is being written: what is asked, the field, and after the answer both forms. */
import { useCallback } from 'react';
import { toast } from 'sonner';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

import { resolveAnswerMode } from '#app/lib/tutor/exercise/answer-mode';
import { unitsOf, type LanguageContent } from '../content/language-content';
import { pickGloss, type LearnerSetup } from '../learner/learner-setup';
import { isByOthers, ownCourseOf, setupForCourse } from '../own/own-courses';
import { OwnExerciseNote } from '../own/own-exercise-note';
import { languageName } from '../text/language-name';
import { reasonText } from '../text/reason-text';
import { SentenceAuthors } from '../text/sentence-authors';
import { TextButton } from '../ui/text-link';
import { AfterAnswer } from './after-answer';
import { ExerciseView } from './exercise/exercise-view';
import { SituationLine } from './exercise/situation-line';
import { RuleStep } from './rule-step';
import type { StartedSession } from './start-session';
import { unitOf, type Entry, type Task } from './task';
import type { Session } from './use-session';
import { useReadBack } from './use-read-back';
import { VerdictNote } from './verdict';
import { FlipWord, MeetWord } from './word-card';
import { isGapAll } from './word-view';
import { authorsOf } from './written-line';

function kindText(
  task: Task,
  { language, isStemPrinted, t }: { language: string; isStemPrinted: boolean; t: TFunction<'session'> },
): string {
  if (task.kind === 'rule') return t(task.form === 'full' ? 'ruleNew' : 'ruleRecap');
  if (task.kind !== 'exercise') return t(task.kind);
  if (task.item.type === 'translate') return t('translate', { language });
  if (task.item.type === 'choose' && isGapAll(task.item.sentence)) return t('chooseSentence');
  return task.item.type === 'gap' && !isStemPrinted ? t('gapWord') : t(task.item.type);
}

function LineHead({
  entry,
  content,
  setup,
  today,
}: {
  entry: Entry;
  content: LanguageContent;
  setup: LearnerSetup;
  today: number;
}) {
  const { t, i18n } = useTranslation('session');
  const { t: tPractice } = useTranslation('practice');
  const { task, reason, isRepeat } = entry;
  const { lang } = content;
  const isStemPrinted =
    task.kind === 'exercise' && task.item.type === 'gap' && resolveAnswerMode(task.item, lang).mode === 'ending';
  const kind = kindText(task, { language: languageName(lang, i18n.language), isStemPrinted, t });
  const ownTitle = ownCourseOf(content.own, unitOf(task))?.course.title ?? null;
  const context = { today, uiLanguage: i18n.language, explainIn: setup.explainIn, units: unitsOf(content), ownTitle };
  // A rule of our course needs no word about where it is from. One of an own course says which course it is.
  const isPlain = reason === null || (task.kind === 'rule' && ownTitle === null);
  const from = isPlain ? null : reasonText(reason, { ...context, t: tPractice });
  return (
    <p className="flex flex-wrap items-baseline gap-x-2">
      <span className="text-sm font-semibold">{isRepeat ? `${t('again')}: ${kind}` : kind}</span>
      {from !== null && <span className="text-[0.8125rem] text-muted-foreground">{from}</span>}
    </p>
  );
}

export interface CurrentLineProps {
  session: Session;
  entry: Entry;
  started: StartedSession;
  setup: LearnerSetup;
}

export function CurrentLine({ session, entry, started, setup: learner }: CurrentLineProps) {
  const { t } = useTranslation('session');
  const { content } = started;
  const { state, act } = session;
  const { shown, isHinted, nudge } = state;
  const { task } = entry;
  const { lang } = content;
  const own = ownCourseOf(content.own, unitOf(task));
  const setup = setupForCourse(learner, own);

  const isUnchecked = shown?.kind === 'not-checked' && task.kind === 'exercise';
  const readBack = useReadBack({ text: isUnchecked ? shown.feedback.given : null, from: lang, to: setup.glossLang });

  const remove = useCallback(() => {
    const isExercise = task.kind === 'exercise';
    const undo = isExercise ? act.hideExercise() : act.leaveOut();
    toast(t(isExercise ? 'hideToast' : 'leaveOutToast'), { action: { label: t('undo'), onClick: undo } });
  }, [task, act, t]);

  const head = <LineHead entry={entry} content={content} setup={setup} today={started.day} />;
  const leaveOut = <TextButton onClick={remove}>{t('leaveOut')}</TextButton>;

  if (task.kind === 'rule') {
    return (
      <>
        {head}
        <RuleStep unit={task.unit} form={task.form} lang={lang} setup={setup} onNext={act.goOn} />
      </>
    );
  }
  if (task.kind === 'meet') {
    return (
      <>
        {head}
        <MeetWord word={task.word} lang={lang} onNext={act.goOn} leaveOut={leaveOut} />
      </>
    );
  }
  if (task.kind === 'flip') {
    return (
      <>
        {head}
        <FlipWord word={task.word} lang={lang} onGrade={act.grade} leaveOut={leaveOut} />
      </>
    );
  }

  const isAnswered = shown !== null;
  const gloss = task.kind === 'exercise' ? pickGloss(task.item.gloss, setup) : null;
  const ownNote =
    own === null || task.kind !== 'exercise' ? null : <OwnExerciseNote own={own} task={task} hide={act.hideExercise} />;
  // In a course of the learner's own a wrong exercise is taken out, so hiding it needs no line of its own.
  const canHide = own === null || isByOthers(own);
  return (
    <>
      {head}
      {task.kind === 'exercise' && <SituationLine item={task.item} lang={lang} explainIn={setup.explainIn} />}
      <ExerciseView
        task={task}
        shown={shown}
        isHinted={isHinted}
        nudge={nudge}
        seed={started.seed}
        lang={lang}
        setup={setup}
        onCheck={act.check}
        onHint={act.hint}
        onReveal={act.reveal}
      />
      <div aria-live="polite" className={isAnswered ? 'mt-5 border-t pt-4' : undefined}>
        {shown !== null && (
          <VerdictNote shown={shown} task={task} content={content} setup={setup} readBack={readBack} />
        )}
      </div>
      <SentenceAuthors authors={authorsOf(task, { glossLang: gloss?.lang ?? null, isAnswered })} className="mt-1" />
      {shown !== null && (
        <AfterAnswer
          shown={shown}
          task={task}
          lang={lang}
          onNext={act.goOn}
          onJudge={act.judge}
          onRedo={act.redo}
          onRemove={canHide ? remove : undefined}
          ownNote={ownNote}
        />
      )}
    </>
  );
}
