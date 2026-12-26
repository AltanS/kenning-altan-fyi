import { useId } from 'react';
import { Check } from 'lucide-react';

export interface ChoiceBoxProps {
  label: string;
  /** One line under the label. */
  hint: string;
  isChecked: boolean;
  onChange: (isChecked: boolean) => void;
}

/** One choice inside a dialog. The whole line is the place to tap. */
export function ChoiceBox({ label, hint, isChecked, onChange }: ChoiceBoxProps) {
  const hintId = useId();
  return (
    <div className="text-sm">
      <label className="relative flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          checked={isChecked}
          onChange={(event) => onChange(event.target.checked)}
          aria-describedby={hintId}
          className="peer size-5 shrink-0 appearance-none rounded-sm border border-brand-ink outline-offset-2"
        />
        <Check aria-hidden="true" className="pointer-events-none invisible absolute left-0.5 size-4 peer-checked:visible" />
        <span>{label}</span>
      </label>
      <p id={hintId} className="pl-8 text-muted-foreground">
        {hint}
      </p>
    </div>
  );
}
