/** Written by hand: React Router makes no types for an unlinked route. See `unlinked` in `app/lib/route-classification.ts`. */
import type { GetAnnotations, GetInfo } from 'react-router/internal';

type Module = typeof import('../explanations');
type Served = GetInfo<{ file: 'root.tsx'; module: Module }>;
type Annotations = GetAnnotations<Omit<Served, 'params'> & { params: Record<never, never>; module: Module; matches: [] }>;

export namespace Route {
  export type LoaderArgs = Annotations['LoaderArgs'];
  export type ActionArgs = Annotations['ActionArgs'];
  export type ComponentProps = Annotations['ComponentProps'];
}
