import { useEffect, useId, useRef, type KeyboardEvent, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';

import { CostLine } from '#app/components/page/cost-line';
import { Button } from '#app/components/ui/button';
import type { EngineStatus } from '#app/lib/ai/contracts';
import type { Lang } from '#app/lib/lang';
import type { Direction, Pair } from '#app/lib/page/pair';

export interface TranslateBoxProps {
  text: string;
  pair: Pair;
  detected: Lang | null;
  /** The direction the next tap goes. */
  direction: Direction;
  cost: EngineStatus | null;
  /** 'working' translates, 'getting' downloads. In both the button waits. */
  busy: 'working' | 'getting' | null;
  onText: (text: string) => void;
  onSubmit: () => void;
}

const TYPING = 'input, textarea, select, [contenteditable="true"], [role="dialog"], [role="alertdialog"]';

/** "/" goes to the box from anywhere on the page, but never out of another field. */
function useSlashFocus(field: RefObject<HTMLTextAreaElement | null>): void {
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent): void => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      if (event.target instanceof Element && event.target.closest(TYPING) !== null) return;
      event.preventDefault();
      field.current?.focus();
      field.current?.select();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [field]);
}

/** What the reader types. On a wide screen it is the left half of the desk, and it keeps its height beside a long answer. */
export function TranslateBox(props: TranslateBoxProps) {
  const { text, pair, detected, direction, cost, busy, onText, onSubmit } = props;
  const { t } = useTranslation('translate');
  const field = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const costId = `${id}-cost`;
  useSlashFocus(field);

  const submit = (): void => {
    if (busy !== null) return;
    if (text.trim() === '') {
      field.current?.focus();
      return;
    }
    // On a phone the keyboard covers the place of the answer.
    if (window.matchMedia('(pointer: coarse)').matches) field.current?.blur();
    onSubmit();
  };
  const onKey = (event: KeyboardEvent): void => {
    // Enter also ends a word in an input method, and then it belongs to that.
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    submit();
  };

  return (
    <form
      noValidate
      className="flex min-w-0 flex-col rounded-2xl border bg-card p-5 lg:self-start text-card-foreground shadow-sm has-[textarea:focus-visible]:border-ring has-[textarea:focus-visible]:ring-[3px] has-[textarea:focus-visible]:ring-ring/50"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {/* High enough on the desk for a few lines, so a longer text does not push the button down at once. */}
      <textarea
        ref={field}
        id={id}
        rows={2}
        value={text}
        lang={pair.from === 'detect' ? (detected ?? undefined) : pair.from}
        aria-label={t('fieldLabel')}
        aria-describedby={costId}
        placeholder={t('placeholder')}
        enterKeyHint="go"
        autoComplete="off"
        className="block field-sizing-content max-h-56 min-h-[3.6rem] w-full resize-none bg-transparent text-lg leading-relaxed outline-none placeholder:text-muted-foreground lg:min-h-48"
        onChange={(event) => onText(event.target.value)}
        onKeyDown={onKey}
      />
      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <CostLine id={costId} direction={direction} cost={cost} />
        <Button type="submit" className="h-11 px-5" pending={busy === 'working'} disabled={busy === 'getting'}>
          {busy === 'working' && t('submitting')}
          {busy !== 'working' && t(cost === null ? 'submit' : 'submitFirst')}
        </Button>
      </div>
    </form>
  );
}
