import type { AnswerEvent, MarkEvent } from '#app/lib/tutor/types';

export function answer(input: Partial<AnswerEvent> & { id: string; itemKey: string; day: number }): AnswerEvent {
  return {
    kind: 'answer',
    at: input.day * 86_400_000,
    deviceId: 'phone',
    exercise: 'recall',
    exerciseId: null,
    verdict: input.rating === 'again' ? 'miss' : 'correct',
    rating: 'good',
    hintUsed: false,
    retry: false,
    ...input,
  };
}

export function mark(input: Pick<MarkEvent, 'id' | 'itemKey' | 'day' | 'kind' | 'ref'>): MarkEvent {
  return { at: input.day * 86_400_000 + 1, deviceId: 'phone', ...input };
}
