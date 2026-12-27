/** The sentences about who wrote a course and who solved it, for every page that shows one. */
import type { TFunction } from 'i18next';

import { providerName } from '#app/components/model/provider-name';
import { modelName } from '#app/lib/own-course/model-choice';
import { PASTED_MODEL } from '#app/lib/shared-courses/course-facts';
import { isOnDevice, isSameWriter, type CourseWriter } from '#app/lib/shared-courses/writer';

type Say = TFunction<['own', 'tutor']>;

export interface Written {
  writer: CourseWriter;
  /** As the reader reads it. */
  day: string;
  /** Only a course that this device made is more than what a file says about itself. */
  isClaim: boolean;
}

export function writtenWords({ writer, day, isClaim }: Written, t: Say): string {
  if (writer.model === PASTED_MODEL) return t(isClaim ? 'own:writtenByChatFile' : 'own:writtenByChat', { day });
  const model = modelName(writer.model);
  if (isOnDevice(writer)) return t(isClaim ? 'tutor:page.byDeviceFile' : 'tutor:page.byDevice', { model, day });
  const provider = writer.via === null ? null : providerName(writer.via);
  if (provider === null) return t(isClaim ? 'own:writtenByFile' : 'own:writtenBy', { model, day });
  return t(isClaim ? 'tutor:page.byProviderFile' : 'tutor:page.byProvider', { model, provider, day });
}

export interface Solved {
  writer: CourseWriter;
  /** The second model, which saw the exercises without their answers. */
  solver: CourseWriter;
  solved: number;
  total: number;
}

export function solvedWords({ writer, solver, solved, total }: Solved, t: Say): string {
  if (isSameWriter(writer, solver)) return t('tutor:page.solvedSelf', { solved, total });
  const model = modelName(solver.model);
  if (isOnDevice(solver)) return t('tutor:page.solvedDevice', { model, solved, total });
  const provider = solver.via === null ? null : providerName(solver.via);
  if (provider === null) return t('own:solvedBy', { model, solved, total });
  return t('tutor:page.solvedProvider', { model, provider, solved, total });
}

/** One line under a course in the list. */
export function listedWords(writer: CourseWriter, t: Say): string {
  if (writer.model === PASTED_MODEL) return t('tutor:page.listByChat');
  const model = modelName(writer.model);
  return t(isOnDevice(writer) ? 'tutor:page.listByDevice' : 'tutor:page.listBy', { model });
}

/** For the page of the owner, which is in English and shows the id. */
export function plainWriter({ via, model }: CourseWriter): string {
  if (via === null) return model;
  return `${model} (${providerName(via) ?? via})`;
}
