/** Sizes as a reader compares them: whole megabytes, one decimal place under ten. */
const MB = 1_000_000;

export function megabytes(bytes: number, language: string): string {
  const mb = bytes / MB;
  const digits = mb < 9.95 && !Number.isInteger(mb) ? 1 : 0;
  return new Intl.NumberFormat(language, { maximumFractionDigits: digits }).format(mb);
}

/** Never 100 before it is done, so nobody waits in front of a full bar. */
export function percent(progress: number): number {
  return Math.min(99, Math.floor(progress * 100));
}
