/** Reads the routing tree of `app/routes.ts` for the tests of the two worlds. No route module is loaded. */
import { readFileSync } from 'node:fs';
import type { RouteConfigEntry } from '@react-router/dev/routes';

import routes from '../../../app/routes';

export interface ServedRoute {
  /** The address, or `/` for the index. */
  path: string;
  /** Relative to `app/`. */
  file: string;
  /** The layout files around it, outermost first. */
  layouts: string[];
}

/** Every address the config serves, with the layouts around it. A layout has no address of its own. */
export function servedRoutes(entries: readonly RouteConfigEntry[] = routes, layouts: string[] = []): ServedRoute[] {
  return entries.flatMap((entry) => {
    const path = entry.index === true ? '/' : entry.path;
    const nested = servedRoutes(entry.children ?? [], [...layouts, entry.file]);
    return path === undefined ? nested : [{ path, file: entry.file, layouts }, ...nested];
  });
}

/** The layouts around one address, or `null` when nothing serves it. */
export function layoutsOf(path: string): string[] | null {
  return servedRoutes().find((route) => route.path === path)?.layouts ?? null;
}

export function readAppFile(file: string): string {
  return readFileSync(new URL(`../../../app/${file}`, import.meta.url), 'utf8');
}

/** The names of a route module that React Router runs on the server. */
const SERVER_EXPORTS = ['loader', 'action', 'middleware', 'headers'] as const;

/** Which of them a module exports, as a declaration or in an export list. */
export function serverExportsOf(source: string): string[] {
  return SERVER_EXPORTS.filter((name) => {
    const isDeclared = new RegExp(String.raw`export\s+(?:async\s+)?(?:function|const|let)\s+${name}\b`).test(source);
    const isListed = new RegExp(String.raw`export\s*\{[^}]*\b${name}\b[^}]*\}`).test(source);
    return isDeclared || isListed;
  });
}
