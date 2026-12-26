/**
 * Whether a build may show model features that have not passed their quality
 * gates yet.
 *
 * `AI_GATES=preview` in the environment of the BUILD opens them, for a private
 * installation that wants to try. The value is compiled in (`vite.config.ts`), so
 * a running app cannot be talked into it by an address or a stored setting.
 *
 * EVERYTHING ELSE IS 'enforced': no variable, an empty one, a typing mistake. The
 * image that readers get must never open a gate because somebody misspelt a word.
 */

/** Only this exact text opens the gates. */
const PREVIEW = 'preview';

export function aiGatesFromEnv(value: string | undefined): 'enforced' | 'preview' {
  return value === PREVIEW ? PREVIEW : 'enforced';
}

/** The compiled value, or nothing in code that Vite has not touched, such as a unit test. */
function compiledValue(): string | undefined {
  try {
    return __AI_GATES__;
  } catch {
    return undefined;
  }
}

export const AI_GATES = aiGatesFromEnv(compiledValue());
