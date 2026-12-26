import { useState } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * The "Generated" marker, which explains itself.
 *
 * A BARE LABEL IS NOT A DISCLOSURE. A reader meeting the word "Generated" cold
 * has no way to know whether it means "computed", "recent" or "unreliable", so
 * the marker carries the sentence with it: `title` for a pointer, and a press
 * that reveals the same line for a touch screen, which has no hover at all.
 */
export function GeneratedMarker() {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const hint = t('translation.generatedHint');

  return (
    <>
      <button
        type="button"
        title={hint}
        aria-expanded={isOpen}
        onClick={() => setIsOpen((previous) => !previous)}
        // A 44px tap target on a phone and the card's own compact height from
        // `sm` up: this marker sits inline with the word, so a permanent 44px
        // box would push every answer line apart on a desktop card.
        className="inline-flex min-h-11 items-center rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:min-h-0"
      >
        {t('translation.generated')}
      </button>
      {isOpen && <p className="mt-1 basis-full text-sm text-muted-foreground">{hint}</p>}
    </>
  );
}
