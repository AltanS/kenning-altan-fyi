import { ArrowLeftRight, ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '#app/components/ui/button';
import { LANGUAGE_CHOICES, languageName } from '#app/lib/dictionary/languages';
import { isLang, type Lang } from '#app/lib/lang';
import { swapped, withFrom, withTo, type Pair } from '#app/lib/page/pair';
import { cn } from '#app/lib/utils';

export interface PageLanguageBarProps {
  pair: Pair;
  /** The language of the text in the box, null while nobody can say. */
  detected: Lang | null;
  ui: Lang;
  onChange: (pair: Pair) => void;
}

interface PickProps {
  label: string;
  value: Pair['from'];
  onPick: (value: string) => void;
  children?: ReactNode;
}

/** The select of the browser: on a phone it opens the wheel or the list that the reader knows from everywhere. */
function LanguagePick({ label, value, onPick, children }: PickProps) {
  return (
    <span className="relative block min-w-0">
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onPick(event.target.value)}
        className="h-11 w-full cursor-pointer appearance-none truncate rounded-md border bg-background pr-8 pl-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
      >
        {children}
        {LANGUAGE_CHOICES.map(({ lang, name }) => (
          <option key={lang} value={lang} lang={lang}>
            {name}
          </option>
        ))}
      </select>
      <ChevronDown
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
    </span>
  );
}

export function PageLanguageBar({ pair, detected, ui, onChange }: PageLanguageBarProps) {
  const { t } = useTranslation('translate');
  // "English (detected)" needs more room than a name alone. The room is there before the first letter, so nothing jumps.
  const isDetecting = pair.from === 'detect';
  return (
    <div
      className={cn(
        'grid gap-2 sm:grid-cols-[1fr_auto_1fr]',
        isDetecting ? 'grid-cols-[1.6fr_auto_1fr]' : 'grid-cols-[1fr_auto_1fr]',
      )}
    >
      <LanguagePick
        label={t('from')}
        value={pair.from}
        onPick={(value) => {
          if (isLang(value) || value === 'detect') onChange(withFrom(pair, value));
        }}
      >
        <option value="detect">
          {isDetecting && detected !== null ? t('detectedAs', { language: languageName(detected, ui) }) : t('detect')}
        </option>
      </LanguagePick>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="size-11"
        aria-label={t('swap')}
        onClick={() => onChange(swapped(pair, detected, ui))}
      >
        <ArrowLeftRight aria-hidden="true" />
      </Button>
      <LanguagePick
        label={t('into')}
        value={pair.to}
        onPick={(value) => {
          if (isLang(value)) onChange(withTo(pair, value));
        }}
      />
    </div>
  );
}
