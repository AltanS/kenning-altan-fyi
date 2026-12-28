/** The model that the browser brings: it is here, it is on its way, or one tap gets it. */
import { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

import type { BrowserLoad } from '#app/components/model/browser-download';
import { QuietButton } from '#app/components/model/quiet-button';
import { localizedLanguageName } from '#app/lib/rooms/language-names';
import { browserState, type BrowserState } from './ai-browser';
import { RowView } from './ai-connection-row';
import { Bar, Warn, WideButton } from './ai-parts';
import type { AiServices } from './ai-services';
import type { AiDevice } from './use-ai-device';
import { useAiText } from './use-ai-text';
import type { AiValues } from './use-ai-values';

const nothing = (): null => null;

export function useBrowserLoad({ browserDownload }: Pick<AiServices, 'browserDownload'>): BrowserLoad | null {
  return useSyncExternalStore(browserDownload.subscribe, browserDownload.read, nothing);
}

export interface BrowserPartProps {
  ai: Pick<AiServices, 'browserDownload'>;
  device: Pick<AiDevice, 'browser'>;
  values: Pick<AiValues, 'lang'>;
  /** It is in the list of connections. */
  isHere: boolean;
}

interface Drawn extends Pick<BrowserPartProps, 'device'> {
  state: BrowserState;
  onGet: () => void;
}

/** The tap goes straight to the browser. Something that waited in between would use it up. */
function useBrowserPart({ ai, device, values, isHere }: BrowserPartProps): Drawn {
  const state = browserState({ isHere, load: useBrowserLoad(ai) });
  return { state, device, onGet: () => void ai.browserDownload.start({ langs: device.browser.langs, lang: values.lang }) };
}

function Failed() {
  const { t } = useTranslation('ai');
  return (
    <div className="mt-1">
      <Warn isAlert>{t('browser.failed')}</Warn>
    </div>
  );
}

export function BrowserRowView({ state, device, onGet }: Drawn) {
  const { t } = useTranslation('ai');
  const text = useAiText();
  const { langs } = device.browser;
  const name = t('connections.browser');
  switch (state.kind) {
    case 'here':
      return <RowView name={name} state={text.browser(state, langs)} isReady />;
    case 'loading':
      return <RowView name={name} state={text.browser(state, langs)} more={<Bar done={state.progress} total={1} label={name} />} />;
    case 'offer':
      return (
        <RowView name={name} state={text.browser(state, langs)} more={state.hasFailed && <Failed />}>
          <QuietButton onClick={onGet}>{t('browser.get')}</QuietButton>
        </RowView>
      );
  }
}

export function BrowserRow(props: BrowserPartProps) {
  return <BrowserRowView {...useBrowserPart(props)} />;
}

/** The learner may take it all the same: they can learn another language tomorrow. */
export function BrowserLacks({ device, values }: Pick<BrowserPartProps, 'device' | 'values'>) {
  const { t, i18n } = useTranslation('ai');
  if (device.browser.langs.includes(values.lang)) return null;
  return (
    <div className="mt-3">
      <Warn>{t('browser.lacks', { language: localizedLanguageName({ code: values.lang, uiLanguage: i18n.language }) })}</Warn>
    </div>
  );
}

/** In the sheet of a role, where the models would stand. What the model is stands in the list above. */
export function BrowserGet(props: Omit<BrowserPartProps, 'isHere'>) {
  const { t } = useTranslation('ai');
  const text = useAiText();
  const { state, onGet } = useBrowserPart({ ...props, isHere: false });
  if (state.kind === 'loading') {
    return (
      <div className="mt-4">
        <p className="text-sm">{text.browser(state, props.device.browser.langs)}</p>
        <Bar done={state.progress} total={1} label={t('connections.browser')} />
      </div>
    );
  }
  return (
    <>
      {state.kind === 'offer' && state.hasFailed && <Failed />}
      <WideButton className="mt-4" onClick={onGet}>
        {t('browser.get')}
      </WideButton>
    </>
  );
}
