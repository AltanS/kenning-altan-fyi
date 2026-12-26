/**
 * The model features that the app is built with.
 *
 * A closed gate already means no control. But the service worker keeps every file of the build, so even a file that
 * loads late would reach every reader, also on a phone that never gets the model. So a feature with no entry in
 * gates.json is left out of the build: with `false` here nothing refers to its code any more. Its tests and the gate
 * run import it from features/ and do not look here.
 *
 * Set one to true together with its first entry in gates.json. tests/unit/model/gates.test.ts holds the two together.
 */
export const HAS_TALK: boolean = false;
export const HAS_MORE_EXAMPLES: boolean = false;
export const HAS_SECOND_ANSWER: boolean = false;
