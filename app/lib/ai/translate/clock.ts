/**
 * English says "2:35 p.m." where German, Turkish and Spanish say "14:35". On a way through English the second engine
 * drops the "p.m." and gives 02.35, twelve hours wrong. So the second engine gets the time with 24 hours. The middle
 * step on the screen stays as the first engine wrote it.
 */
const TWELVE_HOURS = /\b(1[0-2]|0?[1-9])(?:[:.]([0-5]\d))?\s?([ap])\.?\s?m\b\.?/giu;

export function withClock24(english: string): string {
  return english.replace(TWELVE_HOURS, (...parts: [string, string, string | undefined, string, number]) => {
    const [found, hour, minutes = '00', half, index] = parts;
    const hour24 = (Number(hour) % 12) + (half.toLowerCase() === 'p' ? 12 : 0);
    // The last dot of "p.m." is also the end of the sentence.
    const isEnd = found.endsWith('.') && index + found.length === english.trimEnd().length;
    return `${String(hour24).padStart(2, '0')}:${minutes}${isEnd ? '.' : ''}`;
  });
}
