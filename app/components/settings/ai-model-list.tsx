/** The models of one place: the tested ones first, then the others, with a filter where there are many. */
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { TextButton } from '#app/components/practice/ui/text-link';
import { Input } from '#app/components/ui/input';
import { othersOf, type ListedModel, type ModelOption } from './ai-models';
import { RadioRow } from './ai-parts';

export function PickHead({ children }: { children: string }) {
  return <p className="mt-6 mb-2 text-sm font-semibold first:mt-0">{children}</p>;
}

export interface ModelListProps {
  options: readonly ModelOption[];
  chosen: string | null;
  onPick: (model: string) => void;
  /** The honest line and the price of one model. */
  linesOf: (option: ModelOption) => string[];
}

function Rows({ options, chosen, onPick, linesOf }: ModelListProps) {
  return (
    <div className="border-t">
      {options.map((option) => (
        <RadioRow
          key={option.model.id}
          group="model"
          title={option.name}
          lines={linesOf(option)}
          isOn={option.model.id === chosen}
          onPick={() => onPick(option.model.id)}
        />
      ))}
    </div>
  );
}

export function ModelList(props: ModelListProps & { filter: string; onFilter: (text: string) => void }) {
  const { options, chosen, filter, onFilter } = props;
  const { t } = useTranslation('ai');
  const tested = options.filter(({ isTested }) => isTested);
  const { shown, hasFilter, isNoMatch } = othersOf(options, { filter, chosen });
  return (
    <>
      {tested.length > 0 && (
        <>
          <PickHead>{t('pick.tested')}</PickHead>
          <Rows {...props} options={tested} />
        </>
      )}
      {(hasFilter || shown.length > 0) && <PickHead>{t('pick.others')}</PickHead>}
      {hasFilter && (
        <Input
          type="search"
          value={filter}
          aria-label={t('pick.filter')}
          placeholder={t('pick.filter')}
          autoCapitalize="off"
          spellCheck={false}
          className="mb-2 h-11"
          onChange={(event) => onFilter(event.target.value)}
        />
      )}
      {isNoMatch && <output className="mb-2 block text-sm">{t('pick.noMatch', { text: filter.trim() })}</output>}
      {shown.length > 0 && <Rows {...props} options={shown} />}
    </>
  );
}

export interface TypedModelProps {
  provider: string;
  /** null: the place did not say which models it has. */
  models: readonly ListedModel[];
  typed: string;
  onType: (text: string) => void;
}

/** A typed id is only good when the provider has it. A place without a list takes every id. */
export function isKnownId(models: readonly ListedModel[], typed: string): boolean {
  return models.length === 0 || models.some(({ id }) => id === typed.trim());
}

/** For a learner who knows the exact id. */
export function TypedModel({ provider, models, typed, onType }: TypedModelProps) {
  const { t } = useTranslation('ai');
  const [isOpen, setIsOpen] = useState(typed !== '');
  /** Half an id is no mistake, so the field waits until the learner has left it. */
  const [isLeft, setIsLeft] = useState(false);
  const fieldId = useId();
  if (!isOpen) return <TextButton onClick={() => setIsOpen(true)}>{t('pick.typed')}</TextButton>;
  const isBad = isLeft && typed.trim() !== '' && !isKnownId(models, typed);
  return (
    <div className="mt-3">
      <label htmlFor={fieldId} className="mb-1.5 block text-sm">
        {t('pick.typedLabel', { provider })}
      </label>
      <Input
        id={fieldId}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        value={typed}
        aria-invalid={isBad}
        className="h-11 font-mono"
        onBlur={() => setIsLeft(true)}
        onChange={(event) => onType(event.target.value)}
      />
      {isBad && (
        <p role="alert" className="mt-2 text-sm">
          {t('pick.typedUnknown', { provider })}
        </p>
      )}
    </div>
  );
}
