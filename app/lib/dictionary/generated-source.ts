/**
 * The provenance row every generated dictionary row points at.
 *
 * ONE SLUG, READ BY SEVERAL PLACES: the translation job that writes rows under
 * it, the quiz words, the data migration that fills in its licence and wording,
 * and the operator CLI. A literal repeated in each would not fail when one of
 * them was changed, it would quietly stop matching.
 *
 * FOUND BY THE SLUG, NOT BY THE LICENCE. Other rows share its licence, CC0-1.0.
 *
 * The row itself is not created here. It has existed in `sources` since the
 * first migration and is only ever updated.
 */

/** `sources.slug` of the row every generated headword, sense and translation carries. */
export const GENERATED_SOURCE_SLUG = 'llm-generated';
