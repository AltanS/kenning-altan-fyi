/** The browser gives no way to call off a request to IndexedDB. This at least stops waiting for it. */
export async function withinTime<T>({ ms, work, late }: { ms: number; work: Promise<T>; late: () => Error }): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(late()), ms);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
