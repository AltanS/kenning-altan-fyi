/** Puts a finished course on the shelf, and then goes to its page. */
import { useState } from 'react';
import { useNavigate } from 'react-router';

import { madeCoursePath } from '#app/lib/own-course/addresses';
import type { OwnCourse } from '#app/lib/own-course/format';
import { keepMade } from '#app/lib/own-course/keep-made';
import { saveMade } from '#app/lib/own-course/save-made';
import { reportError } from '#app/lib/report-error';

export function useKeep(discard: () => void) {
  const navigate = useNavigate();
  const [hasFailed, setHasFailed] = useState(false);

  async function keep(course: OwnCourse): Promise<void> {
    setHasFailed(false);
    try {
      await keepMade({ course, save: saveMade, discard });
      await navigate(madeCoursePath(course.id), { replace: true });
    } catch (cause) {
      // The run stays, so a paid course is not lost and can be saved again.
      reportError(cause, { operation: 'save-made-course' });
      setHasFailed(true);
    }
  }

  return { keep, hasFailed };
}
