/** Sends a course, after the checks that need no server, and says in one word what came of it. */
import type { OwnCourse } from '#app/lib/own-course/format';
import { coursesClient, type CoursesClient, type Problem } from './client';
import type { ShareRefusal } from './contract';
import { sizeInKb } from './course-facts';

export type SendOutcome =
  | { kind: 'waiting' }
  | { kind: 'public' }
  | { kind: 'too-large'; size: number }
  | { kind: 'faults'; count: number }
  | { kind: 'problem'; problem: Problem | Exclude<ShareRefusal, 'invalid-course' | 'course-too-large'> };

export interface SendInput {
  userId: number;
  course: OwnCourse;
  licenceId: string;
  /** As typed. Empty means no name. */
  name: string;
  parseName: (raw: string) => string | null;
  client?: Pick<CoursesClient, 'share'>;
}

export async function sendCourse({ userId, course, licenceId, name, parseName, client = coursesClient }: SendInput): Promise<SendOutcome> {
  const publicName = name.trim() === '' ? null : parseName(name);
  if (publicName === null && name.trim() !== '') return { kind: 'problem', problem: 'invalid-name' };
  const { size, isTooLarge } = sizeInKb(course);
  if (isTooLarge) return { kind: 'too-large', size };

  const answer = await client.share({ userId, request: { course, publicName, licence: licenceId } });
  if (answer.ok) return { kind: answer.value.state };
  if (answer.problem === 'course-too-large') return { kind: 'too-large', size };
  if (answer.problem === 'invalid-course') return { kind: 'faults', count: Math.max(1, answer.faults.length) };
  return { kind: 'problem', problem: answer.problem };
}
