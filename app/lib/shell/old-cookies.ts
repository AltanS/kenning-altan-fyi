/**
 * Two cookies of the old app: the two languages of its search bar, and which dictionaries were on the device.
 *
 * Nothing reads them any more. They would still go along with every request of that browser for up to a year.
 */
const OLD_COOKIES = ['translate-pair', 'device-dict'] as const;

export function forgetOldCookies(): void {
  for (const name of OLD_COOKIES) document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax`;
}
