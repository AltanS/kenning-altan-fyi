/** Where the screens of the shared courses are. Those of a course on this device are in own-course/addresses.ts. */
export const SHARED_PATH = '/practice/shared';

export function sharedCoursePath(courseId: string): string {
  return `${SHARED_PATH}/${courseId}`;
}
