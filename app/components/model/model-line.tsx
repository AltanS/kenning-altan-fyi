/**
 * Who wrote a text, and where the learner's words go. The same three lines stand on every screen with a model: under
 * an answer, above a field, and under a kept note.
 */
import type { TFunction } from 'i18next';
import { Cpu } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { pillClasses } from '#app/components/page/status-pill';
import { languageName } from '#app/components/practice/text/language-name';
import type { Place } from '#app/lib/ai/model/port';
import { isWithinLimits, type InfoLine } from '#app/lib/ai/tutor/ask-table';
import { whereOf, type ModelMark, type TutorModel } from '#app/lib/ai/tutor/contracts';
import { providerName } from '#app/lib/own-course/model-names';
import { cn } from '#app/lib/utils';

/** The part of a mark that a sentence names. */
export type ModelWho = Pick<ModelMark, 'model' | 'name' | 'maker' | 'provider' | 'place'>;

export function whoOf({ label, name, maker, provider, place }: TutorModel): ModelWho {
  return { model: label, name, maker, provider, place };
}

/** The one a sentence speaks of: "Ollama does not answer." A typed address without a name speaks as its model. */
export function placeName({ provider, name, model }: ModelWho): string {
  return providerName(provider) ?? name ?? model;
}

function placeText(who: ModelWho, t: TFunction<'tutor'>): string | null {
  switch (who.place) {
    case 'device':
      return t('mark.device');
    case 'browser':
      return t('mark.browser');
    case 'this-computer':
      return t('mark.computer', { name: placeName(who) });
    case 'home-network':
      return t('mark.network');
    case 'address':
      return who.name === null ? null : t('mark.address', { host: who.name });
    case 'cloud':
      return t('mark.cloud', { provider: placeName(who) });
  }
}

/** What was tested: answers to a question, the lines of a talk, or suggestions for lines of the learner. */
export type InfoGroup = 'answers' | 'lines' | 'suggestions';

const INFO_KEYS = {
  answers: {
    read: 'info.answers.read',
    judged: 'info.answers.judged',
    odd: 'info.answers.odd',
    weak: 'info.answers.weak',
    untested: 'info.answers.untested',
  },
  lines: {
    read: 'info.lines.read',
    judged: 'info.lines.judged',
    odd: 'info.lines.odd',
    weak: 'info.lines.weak',
    untested: 'info.lines.untested',
  },
  suggestions: {
    read: 'info.suggestions.read',
    judged: 'info.suggestions.judged',
    odd: 'info.suggestions.odd',
    weak: 'info.suggestions.weak',
    untested: 'info.suggestions.untested',
  },
} as const satisfies Record<InfoGroup, Record<InfoLine['standing'] | 'odd', string>>;

/** "Weak" is said only when too many answers were wrong. When too many were only odd, the numbers speak alone. */
export function infoKey({ standing, samples, wrong, misfit }: InfoLine, group: InfoGroup): string {
  const keys = INFO_KEYS[group];
  if (samples === null || wrong === null || misfit === null) return keys.untested;
  if (standing !== 'weak') return keys[standing];
  return isWithinLimits({ samples, wrong, misfit: 0 }) ? keys.odd : keys.weak;
}

/** The sentence about our tests alone, for a place that has named the model already. */
export function InfoText({ info, group }: { info: InfoLine; group: InfoGroup }) {
  const { t, i18n } = useTranslation('tutor');
  const { samples, wrong, misfit, readBy, lang } = info;
  return t(infoKey(info, group), { name: readBy, language: languageName(lang, i18n.language), samples, wrong, misfit });
}

export interface ModelLineProps {
  who: ModelWho;
  info: InfoLine;
  group?: InfoGroup;
}

/** The pill with the name of the model, where it runs, and what our tests say about it. */
export function ModelLine({ who, info, group = 'answers' }: ModelLineProps) {
  const { t } = useTranslation('tutor');
  const place = placeText(who, t);
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className={cn(pillClasses('hint'), 'bg-card')}>
        <Cpu className="size-3.25 shrink-0" aria-hidden="true" />
        <span className="min-w-0 wrap-anywhere">{who.model}</span>
      </span>
      <span className="text-xs text-muted-foreground">
        {place !== null && `${place} `}
        <InfoText info={info} group={group} />
      </span>
    </div>
  );
}

/** "OpenRouter and Anthropic", in the language of the interface. */
function namesText(who: ModelWho, language: string): string {
  const { names } = whereOf({ ...who, name: who.name ?? placeName(who) });
  return new Intl.ListFormat(language, { type: 'conjunction' }).format(names);
}

/** Where the words will go. It stands above every field that a model reads. */
export function PlaceLine({ who, id }: { who: ModelWho; id?: string }) {
  const { t, i18n } = useTranslation('tutor');
  return (
    <p id={id} className="max-w-[60ch] text-xs text-muted-foreground">
      {t(whereOf(who).key, { name: namesText(who, i18n.language) })}
    </p>
  );
}

const WENT_KEYS = {
  device: 'went.on-device',
  browser: 'went.in-browser',
  'this-computer': 'went.on-computer',
  'home-network': 'went.on-network',
  address: 'went.to-address',
  cloud: 'went.to-provider',
} as const satisfies Record<Place, string>;

/** Where the words went, for a text that was kept. */
export function WentLine({ who }: { who: ModelWho }) {
  const { t, i18n } = useTranslation('tutor');
  return (
    <p className="mt-2 text-xs text-muted-foreground">
      {t(WENT_KEYS[who.place], { name: namesText(who, i18n.language) })}
    </p>
  );
}
