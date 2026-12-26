/** A day 'YYYY-MM-DD' of the server or of a course, in the language of the app. English with the day first. */
export function formatDay(day: string, { uiLanguage, withYear }: { uiLanguage: string; withYear: boolean }): string {
  const options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', ...(withYear && { year: 'numeric' }), timeZone: 'UTC' };
  return new Intl.DateTimeFormat(uiLanguage === 'en' ? 'en-GB' : uiLanguage, options).format(Date.parse(`${day}T00:00:00Z`));
}
