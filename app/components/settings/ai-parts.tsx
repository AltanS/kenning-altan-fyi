/** The small parts that more than one screen of the AI section uses. */
import { useEffect, useId, useRef, type ComponentProps, type ReactNode, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Check, ChevronRight, TriangleAlert } from 'lucide-react';

import { TextButton } from '#app/components/practice/ui/text-link';
import { Button } from '#app/components/ui/button';
import { Input } from '#app/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '#app/components/ui/select';
import { Sheet, SheetContent, SheetTitle } from '#app/components/ui/sheet';
import { cn } from '#app/lib/utils';
import type { Option } from './row';

/** Something needs the learner. The sign and the broken line say so without the colour. `isCompact` is for a row of a list. */
export function Warn({ children, isAlert = false, isCompact = false }: { children: ReactNode; isAlert?: boolean; isCompact?: boolean }) {
  return (
    <p
      role={isAlert ? 'alert' : undefined}
      className={cn('flex items-start gap-2 rounded-lg border border-dashed border-miss-border bg-miss-subtle text-sm text-foreground', isCompact ? 'w-fit max-w-full px-2 py-1' : 'px-3 py-2')}
    >
      <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-miss" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/** Something has worked. A screen reader says it by itself. */
export function Done({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <output className={cn('flex items-center gap-2 text-sm text-success', className)}>
      <Check aria-hidden="true" className="size-4 shrink-0" />
      <span className="min-w-0">{children}</span>
    </output>
  );
}

/** The one button that ends a step of a sheet. */
export function WideButton({ className, ...props }: ComponentProps<typeof Button>) {
  return <Button type="button" className={cn('h-11 w-full px-4', className)} {...props} />;
}

export function BackRow({ label, onBack }: { label?: string; onBack: () => void }) {
  const { t } = useTranslation('ai');
  return (
    <TextButton className="-mt-2" onClick={onBack}>
      <ArrowLeft aria-hidden="true" />
      {label ?? t('add.back')}
    </TextButton>
  );
}

/** One way to a model, with the button that takes it. Cards beside each other have their buttons on one line. */
export function WayCard({ title, lines, isMain, children }: { title: string; lines: readonly string[]; isMain: boolean; children: ReactNode }) {
  return (
    <section className={cn('flex flex-col rounded-xl border bg-card p-4 shadow-xs', isMain && 'border-border-strong')}>
      <p className="font-semibold">{title}</p>
      {lines.map((line, at) => (
        <p key={line} className={cn('mt-1 text-sm', at > 0 && 'text-muted-foreground')}>
          {line}
        </p>
      ))}
      <div className="mt-auto pt-3">{children}</div>
    </section>
  );
}

/** A card that opens the next step. It is no link. */
export function StepRow({ title, note, className, onOpen }: { title: string; note: string; className?: string; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        'group mt-2 grid min-h-14 w-full cursor-pointer grid-cols-[1fr_auto] items-center gap-x-4 gap-y-0.5 rounded-xl border bg-card p-4 text-left shadow-xs outline-none hover:bg-surface-subtle focus-visible:ring-[3px] focus-visible:ring-ring/50',
        className,
      )}
    >
      <span className="min-w-0 font-semibold underline-offset-4 group-hover:underline">{title}</span>
      <ChevronRight aria-hidden="true" className="row-span-2 size-4" />
      <span className="text-xs text-muted-foreground">{note}</span>
    </button>
  );
}

export interface RadioRowProps {
  /** The name of the group. */
  group: string;
  title: string;
  lines: readonly string[];
  isOn: boolean;
  onPick: () => void;
}

export function RadioRow({ group, title, lines, isOn, onPick }: RadioRowProps) {
  return (
    <label
      className={cn(
        'mt-2 grid min-h-11 cursor-pointer grid-cols-[1.25rem_1fr] gap-x-2.5 rounded-lg border p-3 shadow-xs',
        isOn ? 'border-target bg-target-subtle' : 'bg-card',
      )}
    >
      <input type="radio" name={group} checked={isOn} onChange={onPick} className="mt-0.75 size-4.5 accent-primary" />
      <span className="min-w-0">
        <span className={cn('block wrap-anywhere', isOn && 'font-medium')}>{title}</span>
        {lines.map((line) => (
          <span key={line} className="block text-xs text-muted-foreground">
            {line}
          </span>
        ))}
      </span>
    </label>
  );
}

export function FieldLabel({ htmlFor, id, children, isFirst = false }: { htmlFor?: string; id?: string; children: ReactNode; isFirst?: boolean }) {
  const className = cn('mb-1.5 block text-sm font-semibold', isFirst ? 'mt-1' : 'mt-6');
  if (htmlFor === undefined) {
    return (
      <p id={id} className={className}>
        {children}
      </p>
    );
  }
  return (
    <label htmlFor={htmlFor} className={className}>
      {children}
    </label>
  );
}

interface PickFieldProps<V extends string> {
  label: string;
  value: V;
  options: readonly Option<V>[];
  onChange: (value: V) => void;
}

/** A question with a list of answers under it, as wide as the sheet. */
export function PickField<V extends string>({ label, value, options, onChange }: PickFieldProps<V>) {
  const labelId = useId();
  return (
    <>
      <FieldLabel id={labelId} isFirst>
        {label}
      </FieldLabel>
      <Select
        value={value}
        onValueChange={(next) => {
          const option = options.find((candidate) => candidate.value === next);
          if (option !== undefined) onChange(option.value);
        }}
      >
        <SelectTrigger aria-labelledby={labelId} className="h-11 w-full data-[size=default]:h-11">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value} className="min-h-11">
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
}

interface SecretFieldProps {
  id: string;
  /**
   * The only way to the text. It is no state and no attribute, so the key stands nowhere in the page but in the
   * field itself, and a tool that copies the page does not copy it.
   */
  fieldRef: Ref<HTMLInputElement>;
  placeholder?: string;
  isBad?: boolean;
  onTyped: () => void;
}

export function SecretField({ id, fieldRef, placeholder, isBad = false, onTyped }: SecretFieldProps) {
  return (
    <Input
      id={id}
      ref={fieldRef}
      type="password"
      autoComplete="off"
      autoCapitalize="off"
      spellCheck={false}
      placeholder={placeholder}
      aria-invalid={isBad}
      onInput={onTyped}
      className="h-11 font-mono"
    />
  );
}

export function Bar({ done, total, label }: { done: number; total: number; label: string }) {
  return (
    <progress
      aria-label={label}
      value={done}
      max={total}
      className="mt-2 block h-1.5 w-full appearance-none overflow-hidden rounded-full border-0 bg-accent [&::-moz-progress-bar]:bg-target [&::-webkit-progress-bar]:bg-accent [&::-webkit-progress-value]:bg-target"
    />
  );
}

/** From the bottom on a phone, from the right on a wider screen. */
const SHEET = cn(
  'max-h-[92svh] gap-0 overflow-y-auto',
  'sm:inset-y-0 sm:right-0 sm:left-auto sm:h-full sm:max-h-none sm:w-full sm:max-w-lg sm:border-t-0 sm:border-l',
  'sm:data-[state=closed]:slide-out-to-bottom-0 sm:data-[state=closed]:slide-out-to-right sm:data-[state=open]:slide-in-from-bottom-0 sm:data-[state=open]:slide-in-from-right',
);

export interface AiSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  /** Another step starts at its top. */
  step: string;
  children: ReactNode;
}

export function AiSheet({ isOpen, onClose, title, step, children }: AiSheetProps) {
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    body.current?.parentElement?.scrollTo({ top: 0 });
  }, [step]);
  return (
    <Sheet open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="bottom" aria-describedby={undefined} className={SHEET}>
        <SheetTitle className="p-4 pr-14 font-display text-xl tracking-tight">{title}</SheetTitle>
        <div ref={body} className="px-4 pb-6">
          {children}
        </div>
      </SheetContent>
    </Sheet>
  );
}
