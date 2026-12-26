import type { ReactNode } from 'react';
import { useLocation } from 'react-router';

import { Link } from '#app/components/link';
import { exerciseAnchor } from '../own-course/course-reader';

/**
 * A way to an exercise further down on the same page.
 *
 * NOT A PLAIN `<a href="#...">`. The router takes every such jump for the same place in the history, and puts the
 * reader back to where the last one ended. The search stays, because it names the version that is open.
 */
export function ExerciseLink({ exerciseId, children }: { exerciseId: string; children: ReactNode }) {
  const { search } = useLocation();
  return (
    <Link to={{ search, hash: exerciseAnchor(exerciseId) }} className="font-semibold underline underline-offset-4">
      {children}
    </Link>
  );
}
