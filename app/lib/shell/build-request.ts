/**
 * Whether the server code runs inside `pnpm build`, to write the app document.
 *
 * React Router sets the variable around the prerender. There is no reader then,
 * no database and no secret. Client-safe: in a browser there is no `process`.
 */
export function isBuildRequest(): boolean {
  return globalThis.process?.env.IS_RR_BUILD_REQUEST === 'yes';
}
