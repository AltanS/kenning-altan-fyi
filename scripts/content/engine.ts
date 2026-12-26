/**
 * The one door from the content checks to the app's engine code. "Every check runs the real engine code,
 * not a copy": what an author proves here is what the learner gets.
 */
export { checkItem } from '#app/lib/tutor/check/check-item';
export { expand } from '#app/lib/tutor/check/expand';
export { normalise, toKnownForms } from '#app/lib/tutor/check/normalise';
