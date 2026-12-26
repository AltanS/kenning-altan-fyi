import type { Lang } from '#app/lib/lang';

const ARTICLES = {
  en: /^(?:the|an?)\s+(?=\S)/iu,
  de: /^(?:der|die|das|den|dem|des|ein|eine[mnrs]?)\s+(?=\S)/iu,
  es: /^(?:el|la|los|las|una?|un[oa]s)\s+(?=\S)/iu,
  tr: /^bir\s+(?=\S)/iu,
} as const satisfies Record<Lang, RegExp>;

/** The text without the article it starts with, in any case and gender. */
export function withoutArticle(text: string, lang: Lang): string {
  return text.replace(ARTICLES[lang], '');
}
