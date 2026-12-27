import { useNavigate } from 'react-router';

import { useTutorServices } from '#app/components/model/tutor-services';
import type { Tutor } from '#app/lib/ai/tutor/contracts';
import { newCourseAddress } from '#app/lib/own-course/addresses';
import { wishDraft } from '#app/lib/own-course/wish-draft';
import { reportError } from '#app/lib/report-error';

type WishAnchor = Parameters<Tutor['courseWish']>[0];

/**
 * Opens the course maker with a wish that code has written. The learner reads it there and may change it, and nothing
 * starts by itself. The wish travels in the tab and not in the address.
 */
export function useMakeCourse(): (anchor: WishAnchor) => void {
  const { tutor } = useTutorServices();
  const navigate = useNavigate();

  async function make(anchor: WishAnchor): Promise<void> {
    const wish = await tutor.courseWish(anchor);
    if (wish !== null) wishDraft.change({ ...wish, isPasting: false });
    await navigate(newCourseAddress());
  }

  return (anchor) => {
    make(anchor).catch((cause: Error) => {
      reportError(cause, { operation: 'course-wish', kind: anchor.kind });
      // The maker works with an empty field too.
      void navigate(newCourseAddress());
    });
  };
}
