import { useId, useState } from 'react';
import { ChevronDown, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { cn } from '#app/lib/utils';

/**
 * The "Generated" marker, which explains itself.
 *
 * A BARE LABEL IS NOT A DISCLOSURE. A reader meeting the word "Generated" cold
 * has no way to know whether it means "computed", "recent" or "unreliable", so
 * the marker carries the sentence with it: `title` for a pointer, and a press
 * that reveals the same line for a touch screen, which has no hover at all.
 *
 * VIOLET WITH A DOTTED LINE, like everything that a model wrote (DESIGN.md
 * section 0), so the marker can be told from the other pills beside it.
 */
export function GeneratedMarker() {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const hintId = useId();
  const hint = t('translation.generatedHint');

  return (
    <>
      <button
        type="button"
        title={hint}
        aria-expanded={isOpen}
        aria-controls={hintId}
        onClick={() => setIsOpen((previous) => !previous)}
        // The marker is quiet and small, and the area around it that takes a tap is 44px high.
        className="relative inline-flex min-h-6 items-center gap-1.5 rounded-full border border-dotted border-hint-border bg-hint-subtle px-2.5 py-0.5 text-xs font-medium text-hint transition-colors outline-none after:absolute after:-inset-x-1 after:-inset-y-2.5 hover:border-hint focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <Sparkles aria-hidden="true" className="size-3.5 shrink-0" />
        {t('translation.generated')}
        <ChevronDown aria-hidden="true" className={cn('size-3.5 shrink-0', isOpen && 'rotate-180')} />
      </button>
      <p id={hintId} hidden={!isOpen} className="mt-1 max-w-[60ch] basis-full text-sm text-muted-foreground">
        {hint}
      </p>
    </>
  );
}
