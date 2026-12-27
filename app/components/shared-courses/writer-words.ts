/** The sentences about who wrote a course and who solved it, for every page that shows one. */
import type { TFunction } from 'i18next';

import type { Writer } from '#app/lib/own-course/format';
import { providerName } from '#app/lib/own-course/model-names';
import { isPasted, isSameWriter, shownWriter } from '#app/lib/own-course/writers';

type Say = TFunction<['own', 'tutor']>;

export interface Written {
  writer: Writer;
  /** As the reader reads it. */
  day: string;
  /** Only a course that this device made is more than what a file says about itself. */
  isClaim: boolean;
}

export function writtenWords({ writer, day, isClaim }: Written, t: Say): string {
  if (isPasted(writer)) return t(isClaim ? 'own:writtenByChatFile' : 'own:writtenByChat', { day });
  const shown = shownWriter(writer);
  const { model } = shown;
  switch (shown.place) {
    case 'device':
      return t(isClaim ? 'tutor:page.byDeviceFile' : 'tutor:page.byDevice', { model, day });
    case 'provider':
      return t(isClaim ? 'tutor:page.byProviderFile' : 'tutor:page.byProvider', { model, provider: shown.provider, day });
    case 'unknown':
      return t(isClaim ? 'own:writtenByFile' : 'own:writtenBy', { model, day });
  }
}

export interface Solved {
  writer: Writer;
  /** The second model, which saw the exercises without their answers. */
  solver: Writer;
  solved: number;
  total: number;
}

export function solvedWords({ writer, solver, solved, total }: Solved, t: Say): string {
  if (isSameWriter(writer, solver)) return t('tutor:page.solvedSelf', { solved, total });
  const shown = shownWriter(solver);
  const { model } = shown;
  switch (shown.place) {
    case 'device':
      return t('tutor:page.solvedDevice', { model, solved, total });
    case 'provider':
      return t('tutor:page.solvedProvider', { model, provider: shown.provider, solved, total });
    case 'unknown':
      return t('own:solvedBy', { model, solved, total });
  }
}

/** One line under a course in the list. */
export function listedWords(writer: Writer, t: Say): string {
  if (isPasted(writer)) return t('tutor:page.listByChat');
  const { place, model } = shownWriter(writer);
  return t(place === 'device' ? 'tutor:page.listByDevice' : 'tutor:page.listBy', { model });
}

/** For the page of the owner, which is in English and shows the id. */
export function plainWriter({ via, model }: Writer): string {
  if (via === null) return model;
  return `${model} (${providerName(via) ?? via})`;
}
