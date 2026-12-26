/**
 * What every prompt module needs: the error for a markdown file that did not ship,
 * and the substitution that refuses to leave a placeholder behind.
 *
 * THE PLACEHOLDER GUARD IS THE POINT OF THIS MODULE.
 *   Substitution is find-and-replace, and find-and-replace fails silently. Rename
 *   `{{lemma}}` in the markdown and every rendered prompt would carry the LITERAL
 *   text `{{lemma}}` where the word should be. The model would answer, the output
 *   would parse, the row would be written, and it would be about nothing. Nothing
 *   else in the chain can notice that.
 */

/** Thrown when no candidate path holds the prompt markdown. */
export class PromptFileNotShippedError extends Error {
  constructor(candidates: string[]) {
    super(
      `The prompt file was not shipped. Tried ${candidates.join(' and ')}. ` +
        'The markdown is not emitted by the bundler, so it has to travel with the image ' +
        'as a plain file next to the sources.',
    );
    this.name = 'PromptFileNotShippedError';
  }
}

/** Thrown when a rendered prompt still carries a `{{...}}` placeholder. */
export class UnresolvedPlaceholderError extends Error {
  constructor(placeholders: string[]) {
    super(
      `The prompt still carries ${placeholders.join(', ')} after substitution. ` +
        'A placeholder in the markdown has no value behind it, most likely because it was ' +
        'renamed on one side only. Sending this prompt would ask the model about the literal ' +
        'placeholder text.',
    );
    this.name = 'UnresolvedPlaceholderError';
  }
}

/** A fresh matcher every time, so no `lastIndex` is ever shared between calls. */
function placeholderPattern(): RegExp {
  return /\{\{([A-Za-z0-9_]+)\}\}/g;
}

/**
 * Replace every `{{name}}` in `template` with its value, and refuse to return a
 * string that still holds one.
 *
 * @throws UnresolvedPlaceholderError when a placeholder had no value.
 */
export function substitutePlaceholders(template: string, values: Record<string, string>): string {
  const table = new Map(Object.entries(values));
  const rendered = template.replaceAll(placeholderPattern(), (match: string, name: string) => table.get(name) ?? match);

  const survivors = [...rendered.matchAll(placeholderPattern())].map((match) => match[0]);
  if (survivors.length > 0) throw new UnresolvedPlaceholderError(survivors);

  return rendered;
}
