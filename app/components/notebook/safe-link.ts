/**
 * Old answers were written by a model, so an address in them is untrusted. Only an https address becomes
 * a link. Anything else, a `javascript:` address above all, stays plain text.
 */
export function httpsUrl(value: string | undefined): string | null {
  if (value === undefined || !URL.canParse(value)) return null;
  const url = new URL(value);
  return url.protocol === 'https:' ? url.href : null;
}
