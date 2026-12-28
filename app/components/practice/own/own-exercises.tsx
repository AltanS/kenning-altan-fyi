import { useCallback, useId, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ReadExercises } from '#app/components/own-course/course-reader';
import { exercisePlaces } from '#app/components/own-course/exercise-places';
import { asShared } from '#app/lib/own-course/copy';
import type { OwnItem, OwnPart } from '#app/lib/own-course/format';
import type { ShelfCourse } from '#app/lib/own-course/shelf';
import { reportError } from '#app/lib/report-error';
import { useLive, useStore } from '#app/lib/store/use-live';
import { skillKey, type Unit } from '#app/lib/tutor/types';
import { readClock } from '../learner/clock';
import { Section } from '../ui/section';
import { TextButton } from '../ui/text-link';
import { hiddenIn, hideExercise } from './hide-exercise';
import { isByOthers } from './own-courses';
import { ReportButton } from './report-exercise';
import { itemIdOf } from './take-out';
import { useTakeOut } from './use-take-out';

const NONE: string[] = [];

export interface OwnExercisesProps {
  own: ShelfCourse;
  part: OwnPart;
  unit: Unit;
}

/** The exercises of a part with their answers. They stay shut, because whoever reads them cannot practise them any more. */
export function OwnExercises({ own, part, unit }: OwnExercisesProps) {
  const { t } = useTranslation('own');
  const store = useStore();
  const takeOut = useTakeOut();
  const [isOpen, setIsOpen] = useState(false);
  const listId = useId();
  const { course } = own;
  const itemKey = skillKey(unit.lang, unit.id);
  const hidden = useLive(
    useCallback(() => hiddenIn(store, itemKey), [store, itemKey]),
    NONE,
  );
  const Chevron = isOpen ? ChevronUp : ChevronDown;

  const remove = async ({ id: itemId }: OwnItem): Promise<void> => {
    const exerciseId = unit.items.find((item) => itemIdOf(item.id) === itemId)?.id;
    if (exerciseId === undefined) return;
    try {
      const undoHide = await hideExercise(store, { itemKey, exerciseId, now: () => readClock().now });
      await takeOut({ courseId: course.id, partId: part.id, itemId }, () => {
        undoHide().catch((cause: Error) => reportError(cause, { operation: 'show-exercise-again' }));
      });
    } catch (cause) {
      reportError(cause, { operation: 'take-exercise-out' });
    }
  };

  const takeOutOf = (item: OwnItem) => {
    if (hidden.some((exerciseId) => itemIdOf(exerciseId) === item.id))
      return <span className="text-xs text-muted-foreground">{t('hidden')}</span>;
    return (
      <TextButton className="-my-3" onClick={() => void remove(item)}>
        {t('takeOut')}
      </TextButton>
    );
  };

  const shared = useMemo(() => asShared(course), [course]);
  const reportOf = (item: OwnItem) => <ReportButton course={shared} exercise={item} />;
  const slots = isByOthers(own) ? { below: reportOf } : { aside: takeOutOf };

  return (
    <Section title={t('exercises')}>
      <p className="max-w-[60ch] text-sm text-muted-foreground">{t('exercisesBody')}</p>
      <TextButton className="mt-1 tabular-nums" aria-expanded={isOpen} aria-controls={listId} onClick={() => setIsOpen((was) => !was)}>
        <Chevron aria-hidden="true" />
        {t(isOpen ? 'hideExercises' : 'showExercises', { count: part.items.length })}
      </TextButton>
      <div id={listId} hidden={!isOpen} className="mt-2">
        {isOpen && <ReadExercises items={part.items} places={exercisePlaces(course.parts)} lang={course.lang} explainIn={course.explainIn} {...slots} />}
      </div>
    </Section>
  );
}
