/** Where the screens of the shared courses are. Those of a course on this device are in own-course/addresses.ts. */
export const SHARED_PATH = '/practice/shared';

/** What the account has shared. No course has this as its id: an id has 16 characters. */
export const MINE_PATH = `${SHARED_PATH}/mine`;

export function sharedCoursePath(courseId: string): string {
  return `${SHARED_PATH}/${courseId}`;
}
