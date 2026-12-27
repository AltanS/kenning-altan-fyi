import type { SentenceAuthor } from '#app/lib/tutor/types';
import { cn } from '#app/lib/utils';

const SENTENCE_PAGE = 'https://tatoeba.org/en/sentences/show/';

/** "Tatoeba, CK", with the way to the sentence. The licence of the sentence bank asks for it under every one of its texts. */
export function SentenceAuthors({ authors, className }: { authors: readonly SentenceAuthor[]; className?: string }) {
  if (authors.length === 0) return null;
  return (
    <p className={cn('flex flex-wrap gap-x-4 text-xs text-muted-foreground', className)}>
      {authors.map(({ id, author }) => {
        const name = `Tatoeba, ${author}`;
        // An id that is no number has no page there. The name stands alone then.
        if (!/^\d+$/.test(id)) return <span key={id}>{name}</span>;
        return (
          <a
            key={id}
            href={`${SENTENCE_PAGE}${id}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center underline underline-offset-4 hover:no-underline"
          >
            {name}
          </a>
        );
      })}
    </p>
  );
}
