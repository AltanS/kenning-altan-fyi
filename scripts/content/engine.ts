/**
 * The one door from the content checks to the engine code. "Every check runs the real engine code, not a
 * copy": when the tutor lands its checker in app/lib/tutor/, point this line at it and delete
 * ./reference-checker.ts.
 */
export { checkItem, expand, normalise } from './reference-checker';
