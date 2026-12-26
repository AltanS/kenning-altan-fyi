import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { cn } from '#app/lib/utils';

const VIEWS = [
  { id: 'byDay', to: '/history' },
  { id: 'saved', to: '/saved' },
  { id: 'notes', to: '/notes' },
] as const;

export type NotebookView = (typeof VIEWS)[number]['id'];

/** The three-way switch on top of the notebook. Each view is a link with its own address. */
export function NotebookViews({ current }: { current: NotebookView }) {
  const { t } = useTranslation('notebook');

  return (
    <nav aria-label={t('views')} className="flex gap-1 rounded-xl border p-1">
      {VIEWS.map((view) => (
        <Link
          key={view.id}
          to={view.to}
          aria-current={view.id === current ? 'page' : undefined}
          className={cn(
            'flex min-h-11 flex-1 basis-0 items-center justify-center rounded-lg px-2 text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
            view.id === current ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground',
          )}
        >
          {t(view.id)}
        </Link>
      ))}
    </nav>
  );
}
