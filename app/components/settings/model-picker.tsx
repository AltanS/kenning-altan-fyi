/** One of the two models: the short list, or any id of OpenRouter. */
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { usePrice } from '#app/components/own-course/use-maker';
import { useMoney } from '#app/components/own-course/use-format';
import { Input } from '#app/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '#app/components/ui/select';
import { DEFAULT_MODELS, isModelId, knownName, SHORT_LIST, type Models, type Tier } from '#app/lib/own-course/model-choice';
import { SettingsRow } from './row';

const OTHER = 'other';
const TEXT = {
  advanced: { label: 'modelAdvanced', hint: 'modelAdvancedHint' },
  fast: { label: 'modelFast', hint: 'modelFastHint' },
} as const;

/** What a course costs on the part of one model, or null while that is not known. */
function useShare(tier: Tier, models: Models): string | null {
  const money = useMoney();
  const price = usePrice(models);
  if (!price) return null;
  return money(tier === 'advanced' ? price.writerUsd : price.checkerUsd);
}

function ListItem({ tier, models, id, name }: { tier: Tier; models: Models; id: string; name: string }) {
  const { t } = useTranslation('settings');
  const share = useShare(tier, { ...models, [tier]: id });
  return (
    <SelectItem value={id} className="min-h-11">
      <span className="grid text-left">
        {name}
        {share !== null && <span className="text-xs text-muted-foreground">{t('modelPrice', { price: share })}</span>}
      </span>
    </SelectItem>
  );
}

/** A typed id: what its price list says about it. */
function OtherModel({ tier, models, onPick }: { tier: Tier; models: Models; onPick: (models: Models) => void }) {
  const { t } = useTranslation('settings');
  const money = useMoney();
  const fieldId = useId();
  const current = knownName(models[tier]) === null ? models[tier] : '';
  const [typed, setTyped] = useState(current);
  const price = usePrice(models);
  // The list of prices is there when the defaults have one. Only then does a missing price say "no such model".
  const hasList = Boolean(usePrice(DEFAULT_MODELS));
  const isMalformed = typed.trim() !== '' && !isModelId(typed.trim());
  const isSaved = typed.trim() === models[tier];
  const isUnknown = isMalformed || (isSaved && price === null && hasList);

  function pick(): void {
    const id = typed.trim();
    if (isModelId(id)) onPick({ ...models, [tier]: id });
  }

  return (
    <div className="border-b py-3">
      <label htmlFor={fieldId} className="mb-1.5 block text-sm">
        {t('modelId')}
      </label>
      <Input
        id={fieldId}
        className="h-11 font-mono"
        autoCapitalize="off"
        autoComplete="off"
        spellCheck={false}
        aria-invalid={isUnknown}
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
        onBlur={pick}
        onKeyDown={(event) => {
          if (event.key === 'Enter') pick();
        }}
      />
      {isUnknown && (
        <p role="alert" className="mt-2 text-sm">
          {t('modelIdUnknown')}
        </p>
      )}
      {!isUnknown && isSaved && price && knownName(models[tier]) === null && (
        <p className="mt-2 text-sm text-muted-foreground">{t('modelUntested', { price: money(price.writerUsd + price.checkerUsd) })}</p>
      )}
    </div>
  );
}

export function ModelPicker({ tier, models, onPick }: { tier: Tier; models: Models; onPick: (models: Models) => void }) {
  const { t } = useTranslation('settings');
  const labelId = useId();
  const [isTyping, setIsTyping] = useState(false);
  const name = knownName(models[tier]);
  const isOther = isTyping || name === null;
  const share = useShare(tier, models);

  return (
    <>
      <SettingsRow
        labelId={labelId}
        label={t(TEXT[tier].label)}
        hint={
          <>
            {t(TEXT[tier].hint)}
            {!isOther && share !== null && <span className="block">{t('modelPrice', { price: share })}</span>}
          </>
        }
      >
        <Select
          value={isOther ? OTHER : models[tier]}
          onValueChange={(value) => {
            setIsTyping(value === OTHER);
            if (value !== OTHER) onPick({ ...models, [tier]: value });
          }}
        >
          <SelectTrigger aria-labelledby={labelId} className="w-44 data-[size=default]:h-11">
            <SelectValue>{isOther ? t('modelOther') : name}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {SHORT_LIST[tier].map((option) => (
              <ListItem key={option.id} tier={tier} models={models} id={option.id} name={option.name} />
            ))}
            <SelectItem value={OTHER} className="min-h-11">
              {t('modelOther')}
            </SelectItem>
          </SelectContent>
        </Select>
      </SettingsRow>
      {isOther && <OtherModel tier={tier} models={models} onPick={onPick} />}
    </>
  );
}
