/**
 * Sends an author the decision about their course.
 *
 * Never throws: the decision is stored already, and a mail service that is down must not turn it into an error
 * for the owner. The failure goes to the error log, and the author reads the decision in the app all the same.
 */
import { and, eq } from 'drizzle-orm';

import { CONFIG } from '#app/config';
import { courseDecisionTemplate, type CourseDecision } from '#app/emails/course-decision';
import { getServerT } from '#app/emails/i18n.server';
import { createComponentLogger } from '#app/lib/logger';
import { MINE_PATH } from '#app/lib/shared-courses/paths';
import { OPERATOR } from '#app/routes/legal/operator';
import { MailError, sendMail } from '#app/services/email.server';
import { getRawDb } from '#drizzle/db';
import { sharedCourses, users } from '#drizzle/schema';

const log = createComponentLogger('CourseMail');

export interface Decided {
  courseId: string;
  version: number;
  decision: CourseDecision;
}

export async function tellAuthor({ courseId, version, decision }: Decided): Promise<void> {
  try {
    const [row] = await getRawDb()
      .select({ email: users.email, uiLang: sharedCourses.uiLang, title: sharedCourses.title, reason: sharedCourses.reason })
      .from(sharedCourses)
      .innerJoin(users, eq(users.id, sharedCourses.userId))
      .where(and(eq(sharedCourses.courseId, courseId), eq(sharedCourses.version, version)));
    if (row === undefined) throw new Error('The decided course is not there.');
    const { email, uiLang, title, reason } = row;
    const url = new URL(MINE_PATH, CONFIG.app.url).href;
    const mail = courseDecisionTemplate(getServerT(uiLang), { decision, title, reason, url, address: OPERATOR.imprintEmail });
    await sendMail({ to: email, ...mail });
  } catch (cause) {
    // The text of a mail service can repeat the address it refused, so only its code is logged.
    const why = cause instanceof MailError ? cause.code : String(cause);
    log.error('The mail with a decision did not go out', { courseId, version, decision, reason: why });
  }
}
