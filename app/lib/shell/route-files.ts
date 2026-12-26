/**
 * Loads the files of the screen this page opens on, before the router does.
 *
 * WHY NOT LEAVE IT TO THE ROUTER. When a route file does not arrive, React Router
 * loads the whole page again, at once and WITHOUT ANY LIMIT. A page whose file is
 * gone for good would do that for ever. Loaded here, the failure is one of the
 * start, and `start-rescue.ts` ends it.
 *
 * The browser keeps one copy of a module, so the router finds these files loaded.
 * And they come together with the texts, not after them.
 */
import { matchRoutes, type RouteObject } from 'react-router';
import { z } from 'zod';

/** The part of React Router's own route table that is read here. The build writes the table into a script. */
const manifestSchema = z.object({
  routes: z.record(
    z.string(),
    z.object({
      id: z.string(),
      parentId: z.string().optional(),
      path: z.string().optional(),
      index: z.boolean().optional(),
      module: z.string(),
    }),
  ),
});

type RouteTable = z.infer<typeof manifestSchema>['routes'];

declare global {
  interface Window {
    /** Set by React Router's manifest script, which every document names before the entry file. */
    __reactRouterManifest?: unknown;
  }
}

function childrenOf({ table, parentId }: { table: RouteTable; parentId: string | undefined }): RouteObject[] {
  return Object.values(table)
    .filter((route) => route.parentId === parentId)
    .map(({ id, path, index }) =>
      index === true ? { id, path, index } : { id, path, children: childrenOf({ table, parentId: id }) },
    );
}

/** The files of every route that `pathname` matches, the outermost first. */
export function routeFilesOf({ manifest, pathname }: { manifest: unknown; pathname: string }): string[] {
  const { routes } = manifestSchema.parse(manifest);
  const matches = matchRoutes(childrenOf({ table: routes, parentId: undefined }), pathname) ?? [];
  return matches.flatMap(({ route }) => routes[route.id ?? '']?.module ?? []);
}

/** @throws when one of them cannot be loaded. */
export async function loadRouteFiles(pathname: string): Promise<void> {
  // The document is the one of "/" and names the files of that screen itself.
  if (pathname === '/') return;
  const files = routeFilesOf({ manifest: window.__reactRouterManifest, pathname });
  await Promise.all(files.map((file) => import(/* @vite-ignore */ file)));
}
