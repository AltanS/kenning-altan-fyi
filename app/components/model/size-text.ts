const GIGABYTE = 1_000_000_000;

/** Decimal gigabytes with two digits, in the number style of the interface language. */
export function gigabytes(bytes: number, language: string): string {
  const format = new Intl.NumberFormat(language, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${format.format(bytes / GIGABYTE)} GB`;
}
