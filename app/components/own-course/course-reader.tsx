/**
 * A course with its answers, for somebody who reads it and does not solve it. One reader for three places: the page of
 * a part, "Read all of it" before sharing, and the page where the owner decides.
 *
 * `ReadExercises` is the list of one part, `ReadPart` is all of one part, and `ReadCourse` is the whole course. Each of
 * them takes the two slots of an exercise, one at its right and one below it.
 *
 * EVERY TEXT OF THE COURSE STANDS HERE, right and wrong answers too, because a text that is hidden is a text that
 * nobody read. Only the name of the mistake behind a wrong answer is left out: what the app says about it stands once,
 * in the list of the part. The marks of the format are drawn as the lesson draws them, by the same components. React
 * writes the rest as text, so a tag in it is a tag to read.
 */
import type { ReactNode } from 'react';
import { Check, Info, X, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { OwnCourse, OwnItem, OwnPart } from '#app/lib/own-course/format';
import { cn } from '#app/lib/utils';
import { ExplainText } from '../practice/text/explain-text';
import { languageName } from '../practice/text/language-name';
import { AnswerLine } from '../practice/text/target-text';
import { exercisePlaces, type ExercisePlaces } from './exercise-places';
import { inPlace } from './in-place';
import { Before, Block, Dialogue, Mistakes, Rule, Words, type Languages } from './reader-blocks';
import { itemTexts } from './reader-texts';
import { PANEL } from './panel';
import { BOX, INK, type Tone } from './tones';

/** The address of an exercise on its page. It is made of the id, which stays when the exercise moves to another place. */
export function exerciseAnchor(exerciseId: string): string {
  return `exercise-${exerciseId}`;
}

/** What a page adds to an exercise. `null` adds nothing. */
export interface ReaderSlots {
  /** At its right, such as "Take out". */
  aside?: (item: OwnItem) => ReactNode;
  /** Under it, over the whole width, such as the reports about it. */
  below?: (item: OwnItem) => ReactNode;
}

/** With a full stop, because a sentence follows. An answer that is a sentence has its own. */
const closed = (text: string): string => (/[.!?…]$/u.test(text) ? text : `${text}.`);

const KIND_KEYS = {
  choose: 'session:choose',
  gap: 'session:gapWord',
  order: 'session:order',
  translate: 'session:translate',
} as const satisfies Record<OwnItem['type'], string>;

/** One line about the answers. The sign says whether they are right, wrong or neither, and the words say it too. */
function AnswerNote({ icon: Icon, tone, children }: { icon: LucideIcon; tone: Tone; children: ReactNode }) {
  return (
    <p className="mt-1.5 flex gap-2 text-sm">
      <Icon aria-hidden="true" className={cn('mt-0.5 size-4 shrink-0', INK[tone])} />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

interface ExerciseProps extends Languages, ReaderSlots {
  /** From `exercisePlaces`, over all the parts of the course. */
  places: ExercisePlaces;
}

function ReadExercise({ item, places, lang, explainIn, aside, below }: ExerciseProps & { item: OwnItem }) {
  const { t, i18n } = useTranslation(['own', 'session']);
  const { solved, alsoRight, mistakes, others } = itemTexts(item, lang);
  const isWithGap = item.type === 'gap' || item.type === 'choose';
  return (
    <li id={exerciseAnchor(item.id)} className={cn('grid scroll-mt-4 grid-cols-[minmax(0,1fr)_auto] items-start p-4 wrap-anywhere', PANEL)}>
      <div>
        <p className="text-xs text-muted-foreground">
          <span className="mr-2 font-semibold text-foreground tabular-nums">{places.get(item.id)}</span>
          {t(KIND_KEYS[item.type], { language: languageName(lang, i18n.language) })}
          {isWithGap && item.hint !== null && `: ${item.hint}`}
        </p>
        {item.before !== null && <Before said={item.before} lang={lang} explainIn={explainIn} />}
        {item.situation !== null && (
          <p lang={explainIn} className="mt-1 text-sm">
            {item.situation}
          </p>
        )}
        <div className={cn('mt-2 rounded-lg px-3 py-2', BOX.target)}>
          <p className="text-lg">
            <AnswerLine parts={solved} lang={lang} />
          </p>
          <p lang={explainIn} className="text-sm text-muted-foreground">
            {item.meaning}
          </p>
        </div>
        {item.why !== null && (
          <p lang={explainIn} className="mt-2 text-sm">
            <ExplainText text={item.why} lang={lang} />
          </p>
        )}
        {alsoRight.length > 0 && (
          <AnswerNote icon={Check} tone="success">
            {t('own:alsoRight', { answers: alsoRight.join(' / ') })}
          </AnswerNote>
        )}
        {item.type === 'order' && <p className="mt-1.5 text-sm">{t('own:chips', { chips: item.chips.join(' / ') })}</p>}
        {mistakes.length > 0 && (
          <AnswerNote icon={X} tone="miss">
            {t('own:countsWrong', { answers: mistakes.join(isWithGap ? ', ' : ' / ') })}
          </AnswerNote>
        )}
        {inPlace(others).map(({ at, entry: { answers, says } }) => (
          <AnswerNote key={at} icon={Info} tone="neutral">
            {t('own:noMistake', { answer: closed(answers.join(' / ')) })} <span lang={explainIn}><ExplainText text={says} lang={lang} /></span>
          </AnswerNote>
        ))}
      </div>
      <div className="ml-4 empty:hidden">{aside?.(item)}</div>
      <div className="col-span-2 empty:hidden">{below?.(item)}</div>
    </li>
  );
}

/** The exercises alone, for a page that shows the rule in its own way. */
export function ReadExercises({ items, ...rest }: ExerciseProps & { items: readonly OwnItem[] }) {
  return (
    <ol className="grid grid-cols-[minmax(0,1fr)] gap-3">
      {items.map((item) => (
        <ReadExercise key={item.id} item={item} {...rest} />
      ))}
    </ol>
  );
}

export interface ReadPartProps extends ExerciseProps {
  part: OwnPart;
  /** The place of the part in its course, from 1. */
  number: number;
  /** `false` shows the title and the exercises only. */
  isWithRule?: boolean;
}

export function ReadPart({ part, number, places, isWithRule = true, lang, explainIn, ...slots }: ReadPartProps) {
  const { t } = useTranslation('own');
  const { title, goal, rule, mistakes, words, items } = part;
  return (
    <section className="mt-10 wrap-anywhere">
      <h3 className="border-t pt-5 text-xl font-semibold tracking-tight">
        {number}. {title}
      </h3>
      {isWithRule && (
        <>
          <p lang={explainIn} className="mt-1 max-w-[60ch] text-sm text-muted-foreground">
            <ExplainText text={goal} lang={lang} />
          </p>
          <Rule rule={rule} lang={lang} explainIn={explainIn} />
          <Mistakes mistakes={mistakes} lang={lang} explainIn={explainIn} />
          <Words words={words} lang={lang} explainIn={explainIn} />
        </>
      )}
      {items.length > 0 && (
        <Block title={t('exercises')}>
          <ReadExercises items={items} places={places} lang={lang} explainIn={explainIn} {...slots} />
        </Block>
      )}
    </section>
  );
}

export interface ReadCourseProps extends ReaderSlots {
  course: OwnCourse;
  /** The ids to show, for somebody who has read the rest before. Without it the whole course stands there. */
  only?: { parts: readonly string[]; exercises: readonly string[]; isDialogueNew: boolean } | null;
}

/** The parts of a course. Its title, its goal and who made it belong to the page around it. */
export function ReadCourse({ course: { parts, dialogue, lang, explainIn }, only = null, ...slots }: ReadCourseProps) {
  const places = exercisePlaces(parts);
  const shown = inPlace(parts).map(({ at, entry: part }) => {
    const isWithRule = only === null || only.parts.includes(part.id);
    const items = only === null ? part.items : part.items.filter(({ id }) => only.exercises.includes(id));
    if (!isWithRule && items.length === 0) return null;
    return <ReadPart key={part.id} part={{ ...part, items }} number={at + 1} places={places} isWithRule={isWithRule} lang={lang} explainIn={explainIn} {...slots} />;
  });
  return (
    <>
      {shown}
      {dialogue !== null && (only === null || only.isDialogueNew) && <Dialogue dialogue={dialogue} lang={lang} explainIn={explainIn} />}
    </>
  );
}
