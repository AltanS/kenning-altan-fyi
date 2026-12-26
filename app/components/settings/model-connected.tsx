/** Connected: the account, the two models, and the limit for one course. */
import { useTranslation } from 'react-i18next';
import { TriangleAlert } from 'lucide-react';

import { type ModelChoice, type useKeepChoice } from '#app/components/own-course/use-choice';
import { accountLine } from '#app/lib/own-course/account-line';
import { formatDay, useMoney } from '#app/components/own-course/use-format';
import { Button } from '#app/components/ui/button';
import { maker } from '#app/lib/own-course/client';
import { LIMITS_USD, sameCompany } from '#app/lib/own-course/model-choice';
import type { Account } from '#app/lib/own-course/worker/protocol';
import { ModelNoLimit } from './model-no-limit';
import { ModelPicker } from './model-picker';
import { SelectRow, SettingsRow, SwitchRow } from './row';

type Connected = Extract<Account, { connected: true }>;

export function ModelConnected({
  account,
  choice,
  keep,
  onDisconnect,
}: {
  account: Connected;
  choice: ModelChoice;
  keep: ReturnType<typeof useKeepChoice>;
  onDisconnect: () => void;
}) {
  const { t, i18n } = useTranslation('settings');
  const money = useMoney();
  const company = sameCompany(choice.models);
  const hasNoLimit = account.warning === 'no-limit';

  function state(): string {
    const line = accountLine(account);
    if (line.key === 'modelConnectedPlain') return t(line.key);
    const sums = { left: money(line.leftUsd), limit: money(line.limitUsd) };
    if (line.key === 'modelConnectedNoEnd') return t(line.key, sums);
    return t(line.key, { ...sums, day: formatDay(new Date(line.endsAt), i18n.language) });
  }

  return (
    <div className="mt-3 border-t">
      <SettingsRow label={t('modelAccount')} hint={state()}>
        <Button
          type="button"
          variant="outline"
          className="h-11 px-4"
          onClick={() => {
            maker.send({ type: 'disconnect' });
            onDisconnect();
          }}
        >
          {t('modelDisconnect')}
        </Button>
      </SettingsRow>
      {/* The worker never keeps such a key, so there is nothing to switch. */}
      {hasNoLimit ? (
        <div className="-mt-px">
          <ModelNoLimit limitUsd={choice.limitUsd} back="/settings" stay={choice.stay} canConnect />
        </div>
      ) : (
        <SwitchRow
          label={t('modelStay')}
          hint={t('modelStayHint')}
          checked={account.stayConnected}
          onChange={(stay) => {
            maker.send({ type: 'stay', stay });
            keep('makerStay', stay);
          }}
        />
      )}
      <ModelPicker tier="advanced" models={choice.models} onPick={(models) => keep('makerModels', models)} />
      <ModelPicker tier="fast" models={choice.models} onPick={(models) => keep('makerModels', models)} />
      {company !== null && (
        <output className="flex items-start gap-2 border-b py-3 text-sm">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
          {t('modelSame', { company })}
        </output>
      )}
      <SelectRow
        label={t('modelLimit')}
        hint={t('modelLimitHint')}
        value={String(choice.limitUsd)}
        options={LIMITS_USD.map((usd) => ({ value: String(usd), label: money(usd) }))}
        onChange={(value) => keep('makerLimitUsd', Number(value))}
      />
    </div>
  );
}
