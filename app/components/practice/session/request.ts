/** The addresses of a session: what it asks, and the page it leads back to. */
import type { TopicId } from '#app/lib/dictionary/contracts';
import { sectionPath, topicPath } from '../plan/sections';
import { topicOf } from '../vocab/topics';
import { isWeek } from '../week/paths';
import type { SessionRequest } from './start-session';

export const VOCAB_SESSION_PATH = '/practice/session?vocab=1';

export function topicSessionPath(topic: TopicId): string {
  return `/practice/session?topic=${topic}`;
}

/**
 * `?unit=` practises one unit, `?week` is the lesson of the week, `?topic=` asks the words of one topic, `?vocab=1`
 * the words of the learner, `?plan=short` is "Only 3 minutes today", and without any of them it is the plan.
 */
export function sessionRequest(search: URLSearchParams): SessionRequest {
  if (isWeek(search)) return { kind: 'week' };
  const unitId = search.get('unit');
  if (unitId !== null && unitId !== '') return { kind: 'unit', unitId };
  const topicId = topicOf(search);
  if (topicId !== null) return { kind: 'topic', topicId };
  // A topic that the word list does not have still asked for words.
  if (search.has('topic') || search.get('vocab') === '1') return { kind: 'vocab' };
  return { kind: 'plan', isShort: search.get('plan') === 'short' };
}

/** Where the session was opened. */
export function backPathOf(request: SessionRequest): string {
  if (request.kind === 'topic') return topicPath(request.topicId);
  return request.kind === 'vocab' ? sectionPath('vocabulary') : '/practice';
}
