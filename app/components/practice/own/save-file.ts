import type { CourseFile } from '#app/lib/own-course/course-file';

/** Hands a file to the browser, which asks where to put it or puts it with the downloads. */
export function saveFile({ name, text }: CourseFile): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name;
    anchor.click();
  } finally {
    // The browser holds the file by itself from the click on.
    URL.revokeObjectURL(url);
  }
}
