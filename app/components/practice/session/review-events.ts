/** The events a session writes. None of them holds what the learner typed. */
import type { Lang } from '#app/lib/lang';
import { passRef, roundKey } from '#app/lib/tutor/today/day-facts';
import { rateAnswer } from '#app/lib/tutor/schedule/rate';
import type { AnswerEvent, MarkEvent, Rating, Verdict } from '#app/lib/tutor/types';
import { recordKeyOf, type Entry } from './task';

const MS_MAX = 120_000;

/** When and where. The day is fixed at the start of the session, so a session across 04:00 stays one day. */
export interface EventPlace {
  day: number;
  deviceId: string;
  now: number;
}

export interface AnswerInput {
  entry: Entry;
  verdict: Verdict;
  isHinted: boolean;
  /** The learner's own grade, for a card or an unchecked answer. */
  self: Rating | null;
  /** When the exercise came on the page. */
  askedAt: number;
}

export function answerEvent(
  { entry, verdict, isHinted, self, askedAt }: AnswerInput,
  { day, deviceId, now }: EventPlace,
): AnswerEvent {
  const { task } = entry;
  const itemKey = recordKeyOf(task);
  if (itemKey === null || task.kind === 'rule' || task.kind === 'topic' || task.kind === 'meet')
    throw new Error(`A ${task.kind} step has no answer`);
  const event: AnswerEvent = {
    kind: 'answer',
    id: crypto.randomUUID(),
    itemKey,
    at: now,
    day,
    deviceId,
    exercise: task.kind === 'exercise' ? task.item.type : task.kind,
    exerciseId: task.kind === 'exercise' ? task.item.id : null,
    verdict: verdict.kind,
    rating: rateAnswer({ verdict, hintUsed: isHinted, self }),
    hintUsed: isHinted,
    retry: entry.isRepeat,
    ms: Math.min(MS_MAX, Math.max(0, now - askedAt)),
  };
  if (verdict.kind === 'miss' && verdict.errorTag !== null) event.errorTag = verdict.errorTag;
  return event;
}

export function markEvent(
  { kind, itemKey, ref }: Pick<MarkEvent, 'kind' | 'itemKey' | 'ref'>,
  { day, deviceId, now }: EventPlace,
): MarkEvent {
  return { kind, id: crypto.randomUUID(), itemKey, ref, at: now, day, deviceId };
}

interface LineInput {
  entry: Entry;
  lang: Lang;
  /** True for the first line of a short session. */
  startsShort: boolean;
  /** True for the first line of a round after the day was done. */
  startsMore: boolean;
}

/**
 * What a session writes besides answers, so that the other device sees the same day: that a card without a question
 * was read, and, with the first line of a round, what kind of round it is.
 */
export function passEvents({ entry, lang, startsShort, startsMore }: LineInput, place: EventPlace): MarkEvent[] {
  const pass = (ref: string, itemKey: string): MarkEvent => markEvent({ kind: 'void', itemKey, ref }, place);
  const round = [
    ...(startsMore ? [pass(passRef('more'), roundKey(lang))] : []),
    ...(startsShort ? [pass(passRef('short'), roundKey(lang))] : []),
  ];
  const { task, step } = entry;
  if (step === null || (task.kind !== 'meet' && task.kind !== 'rule')) return round;
  return [...round, pass(passRef(task.kind === 'meet' ? 'meet-word' : 'rule'), step.itemKey)];
}
