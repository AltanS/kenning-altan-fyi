/** Every sentence of the AI section that needs a number, a name or a day. */
import { useTranslation } from 'react-i18next';

import { useMoney, formatDay } from '#app/components/own-course/use-format';
import { dayText } from '#app/components/practice/text/reason-text';
import { modelName } from '#app/lib/ai/model/names';
import type { Connection, ModelInfo, ModelRef, Place, Role } from '#app/lib/ai/model/port';
import { rowOf, type ModelClass } from '#app/lib/ai/tutor/ask-table';
import type { Tutor } from '#app/lib/ai/tutor/contracts';
import type { Lang } from '#app/lib/lang';
import { localizedLanguageName } from '#app/lib/rooms/language-names';
import { learningDay } from '#app/lib/tutor/types';
import type { BrowserState } from './ai-browser';
import type { StateContext, Words } from './ai-connection-state';
import { connectionName } from './ai-names';
import { modelPrice } from './ai-prices';

type Named = Pick<Connection, 'provider' | 'baseUrl' | 'label' | 'place'>;
type Priced = Pick<ModelInfo, 'price' | 'priceFrom'>;

export interface TestedModel {
  model: string;
  place: Place;
  /** The class that the learner chose for it. */
  cls: ModelClass | undefined;
  /** The learned language. */
  lang: Lang;
  infoOf: Tutor['infoOf'];
}

export interface AiText {
  words: (words: Words) => string;
  /** "3.4 GB" */
  size: (bytes: number) => string;
  /** "OpenRouter", "This device" */
  connection: (connection: Named) => string;
  /** "Claude Sonnet 5.6, at OpenRouter" */
  placed: (asked: { ref: ModelRef; connection: Named; info: Pick<ModelInfo, 'name'> | null }) => string;
  /** The honest line of a tutor: what our test of a talk has shown. */
  tested: (asked: TestedModel) => string;
  price: (role: Role, asked: { model: Priced; connection: Named }) => string;
  /** The model that the browser brings, and the languages that it knows. */
  browser: (state: BrowserState, langs: readonly Lang[]) => string;
  /** "Fast model, Advanced model" */
  roles: (roles: readonly Role[]) => string;
  /** What the sentence about a connection needs. */
  state: StateContext;
}

const ROLE_KEYS = { tutor: 'role.tutor', fast: 'role.fast', advanced: 'role.advanced' } as const satisfies Record<Role, string>;

/** Numbers of a test as the learner reads them. The table counts in samples. */
export function per100(count: number, samples: number): number {
  return Math.round((100 * count) / samples);
}

export function useAiText(): AiText {
  const { t, i18n } = useTranslation('ai');
  const { t: tPractice } = useTranslation('practice');
  const money = useMoney();
  const { language } = i18n;

  const connection = (one: Named): string => {
    if (one.place === 'device') return t('connections.device');
    if (one.place === 'browser') return t('connections.browser');
    return connectionName(one);
  };

  return {
    connection,
    words: ({ key, values }) => t(key, values),
    size: (bytes) =>
      t('common:common.gb', { n: new Intl.NumberFormat(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(bytes / 1e9) }),
    placed: ({ ref, connection: at, info }) => {
      const model = modelName({ ref, place: at.place, info });
      const name = connectionName(at);
      switch (at.place) {
        case 'device':
          return t('place.device', { model });
        case 'browser':
          return t('place.browser', { model });
        case 'this-computer':
          return t('place.computer', { model, name });
        case 'home-network':
          return t('place.network', { model });
        case 'address':
          return t('place.address', { model, host: name });
        case 'cloud':
          return t('place.cloud', { model, provider: name });
      }
    },
    tested: ({ model, place, cls, lang, infoOf }) => {
      const row = rowOf(model, place);
      const { samples, wrong, misfit } = infoOf({ family: row.family, cls: cls ?? row.cls, move: 'talk-scene', lang });
      if (samples === null || wrong === null || misfit === null) return t('tutor:info.none');
      return t('tutor:info.talk', { wrong: per100(wrong, samples), misfit: per100(misfit, samples) });
    },
    price: (role, { model, connection: at }) => {
      const price = modelPrice(role, model);
      switch (price.kind) {
        case 'free':
          return t(role === 'tutor' ? 'pick.free' : 'role.free');
        case 'unknown':
          return t('pick.noPrice', { provider: connection(at) });
        case 'questions':
          return t('pick.questions', { price: money(price.usd) });
        case 'course':
          return t('role.price', { price: money(price.usd) });
      }
    },
    browser: (state, langs) => {
      if (state.kind === 'loading') return t('browser.loading', { percent: new Intl.NumberFormat(language, { style: 'percent' }).format(state.progress) });
      const names = langs.map((code) => localizedLanguageName({ code, uiLanguage: language }));
      const languages = new Intl.ListFormat(language === 'en' ? 'en-GB' : language, { type: 'conjunction' }).format(names);
      return t(state.kind === 'offer' ? 'browser.getBody' : 'connections.browserBody', { languages });
    },
    roles: (roles) => roles.map((role) => t(ROLE_KEYS[role])).join(', '),
    state: {
      money,
      day: (iso) => formatDay(new Date(iso), language),
      checkedOn: (at) => {
        const today = learningDay(Date.now());
        return dayText(Math.min(learningDay(at), today), { isPhrase: true, today, uiLanguage: language, t: tPractice });
      },
    },
  };
}
