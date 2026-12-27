/** What a learner should know about the models before a course is written with them. */
import { useTranslation } from 'react-i18next';

import {
  connectionName,
  connectionOf,
  hasKeyWithoutLimit,
  smallWriterOf,
  windowNoteOf,
  type CourseModels,
} from '#app/lib/own-course/course-models';
import { useCount } from './use-format';
import { WarnLine } from './warn-line';

function SmallNote({ models, parts }: { models: CourseModels; parts: number }) {
  const { t } = useTranslation(['own', 'tutor']);
  const small = smallWriterOf(models, parts);
  if (small === null) return null;
  return <WarnLine>{small.minutes === null ? t('smallModel') : t('tutor:practice.small', { minutes: small.minutes })}</WarnLine>;
}

function WindowNote({ models }: { models: CourseModels }) {
  const { t } = useTranslation('own');
  const count = useCount();
  const note = windowNoteOf(models);
  const connection = models.chosen === null ? null : connectionOf(models.chosen.advanced, models.connections);
  if (note === null || connection === null) return null;
  const tokens = count(note.tokens);
  return <WarnLine>{note.has === null ? t('windowHint', { tokens, name: connectionName(connection) }) : t('windowShort', { tokens, has: count(note.has) })}</WarnLine>;
}

export function ModelNotes({ models, parts }: { models: CourseModels; /** How many the course has, or has as a rule. */ parts: number }) {
  const { t } = useTranslation('ai');
  return (
    <>
      <SmallNote models={models} parts={parts} />
      <WindowNote models={models} />
      {models.chosen !== null && hasKeyWithoutLimit(models.chosen, models.connections) && <WarnLine>{t('state.noLimit')}</WarnLine>}
    </>
  );
}
