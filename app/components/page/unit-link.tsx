import { ChevronRight, ScrollText } from 'lucide-react';

import { Link } from '#app/components/link';
import { useUnitTitle } from '#app/components/page/use-unit-title';
import type { Lang } from '#app/lib/lang';

/** One row that leads to a rule card. */
export function UnitRow({ unitId, title }: { unitId: string; title: string }) {
  return (
    <Link to={`/practice/course/${unitId}`} className="group flex min-h-11 items-center gap-2.5 text-sm">
      <ScrollText className="size-4 shrink-0" aria-hidden="true" />
      <span className="underline underline-offset-4 group-hover:no-underline">{title}</span>
      <ChevronRight className="ml-auto size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </Link>
  );
}

/** The same row for a text that knows only the id. Nothing while the course is not on this device. */
export function UnitLink({ unitId, lang }: { unitId: string; lang: Lang }) {
  const title = useUnitTitle(lang, unitId);
  return title === null ? null : <UnitRow unitId={unitId} title={title} />;
}
