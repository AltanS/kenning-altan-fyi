import type { Lang } from '#app/lib/lang';

const MAX_VARIANTS = 64;

function capitalFirst(text: string, lang: Lang): string {
  return text.replace(/\p{L}/u, (letter) => letter.toLocaleUpperCase(lang));
}

function tidy(text: string): string {
  return text
    .replace(/\s+/gu, ' ')
    .replace(/\s+([.,!?])/gu, '$1')
    .replace(/([¿¡])\s+/gu, '$1')
    .trim();
}

function optionsOf(part: string): string[] {
  if (part.startsWith('(')) return ['', part.slice(1, -1)];
  if (part.startsWith('[')) return part.slice(1, -1).split('|');
  return [part];
}

/**
 * Key pattern: "(x)" is optional, "[a|b]" is a choice, no nesting. Returns every full answer.
 * The first one is the model answer: optional parts left out, first choices taken.
 */
export function expand(pattern: string, lang: Lang): string[] {
  let variants = [''];
  for (const part of pattern.split(/(\([^()]*\)|\[[^[\]]*\])/u)) {
    const options = optionsOf(part);
    variants = variants.flatMap((head) => options.map((option) => head + option));
    if (variants.length > MAX_VARIANTS) throw new Error(`More than ${MAX_VARIANTS} variants: ${pattern}`);
  }
  const isSentence = /^[¿¡([]*\p{Lu}/u.test(pattern);
  return variants.map((text) => (isSentence ? capitalFirst(tidy(text), lang) : tidy(text)));
}
