/** Written by hand: React Router makes no types for an unlinked route. See `unlinked` in `app/lib/route-classification.ts`. */
import type { GetAnnotations, GetInfo } from 'react-router/internal';

type Module = typeof import('../favourites');
type Served = GetInfo<{ file: 'root.tsx'; module: Module }>;
type Annotations = GetAnnotations<Omit<Served, 'params'> & { params: Record<never, never>; module: Module; matches: [] }>;

export namespace Route {
  export type ClientActionArgs = Annotations['ClientActionArgs'];
  export type ComponentProps = Annotations['ComponentProps'];
}
