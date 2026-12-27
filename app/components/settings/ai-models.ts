/** Which models the sheet of a role shows, and in what order. */
import { modelName, plainId } from '#app/lib/ai/model/names';
import type { Connection, ModelInfo, Role } from '#app/lib/ai/model/port';
import { rowOf } from '#app/lib/ai/tutor/ask-table';
import type { Tutor } from '#app/lib/ai/tutor/contracts';
import type { Lang } from '#app/lib/lang';
import { SHORT_LIST } from '#app/lib/own-course/model-choice';

/** What the sheet needs of a model. The files of this device have no list of a provider, and they fit in here too. */
export type ListedModel = Pick<ModelInfo, 'id' | 'name' | 'price' | 'priceFrom'>;

export interface ModelOption {
  model: ListedModel;
  name: string;
  isTested: boolean;
}

const SHORT = {
  tutor: [...SHORT_LIST.advanced, ...SHORT_LIST.fast].map(({ id }) => plainId(id)),
  advanced: SHORT_LIST.advanced.map(({ id }) => plainId(id)),
  fast: SHORT_LIST.fast.map(({ id }) => plainId(id)),
} satisfies Record<Role, readonly string[]>;

export interface OptionsInput {
  role: Role;
  place: Connection['place'];
  models: readonly ListedModel[];
  /** The learned language. The tests of a talk are per language. */
  lang: Lang;
  infoOf: Tutor['infoOf'];
}

/**
 * For a course: the ones of the short list, which have written courses for us. For the tutor: a family with a result.
 * A cloud has twenty models of one family, so there it must stand in the short list too.
 */
export function modelOptions({ role, place, models, lang, infoOf }: OptionsInput): ModelOption[] {
  const isInShort = (id: string): boolean => SHORT[role].includes(plainId(id));
  const hasResult = (id: string): boolean => {
    const { family, cls } = rowOf(id, place);
    return infoOf({ family, cls, move: 'talk-scene', lang }).standing !== 'untested';
  };
  const isTested = (id: string): boolean => {
    if (role !== 'tutor') return isInShort(id);
    return hasResult(id) && (place !== 'cloud' || isInShort(id));
  };
  const rank = ({ model, isTested: first }: ModelOption): number => {
    if (!first) return SHORT[role].length + 1;
    const at = SHORT[role].indexOf(plainId(model.id));
    return at === -1 ? SHORT[role].length : at;
  };
  return models
    .map((model) => ({ model, name: modelName({ ref: { model: model.id }, place, info: model }), isTested: isTested(model.id) }))
    .toSorted((a, b) => rank(a) - rank(b));
}

/** A list that fits a screen needs no search. */
const FEW = 8;

export interface Others {
  /** What shows: all of a short list, and of a long one what the learner looks for and what is chosen. */
  shown: ModelOption[];
  hasFilter: boolean;
  /** The learner looks for something that is not here. */
  isNoMatch: boolean;
}

export function othersOf(options: readonly ModelOption[], { filter, chosen }: { filter: string; chosen: string | null }): Others {
  const others = options.filter(({ isTested }) => !isTested);
  if (others.length <= FEW) return { shown: others, hasFilter: false, isNoMatch: false };
  const wanted = filter.trim().toLowerCase();
  const fits = ({ model, name }: ModelOption): boolean => wanted !== '' && (name + ' ' + model.id).toLowerCase().includes(wanted);
  return {
    shown: others.filter((option) => fits(option) || option.model.id === chosen),
    hasFilter: true,
    isNoMatch: wanted !== '' && !others.some(fits),
  };
}

/** Whether the learner may say "treat it as a capable model": we know nothing about it, and it is not one already. */
export function mayBeCapable({ option, place }: { option: ModelOption; place: Connection['place'] }): boolean {
  if (place === 'device' || place === 'browser') return false;
  return !option.isTested && rowOf(option.model.id, place).cls !== 'capable';
}

/** The key of one model at one connection, as the store keeps it. */
export function modelKey(connectionId: string, model: string): string {
  return connectionId + ' ' + model;
}
