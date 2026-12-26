import { Check, Cpu } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '#app/components/ui/button';
import { EXPLAIN_LANGS, type ExplainLang } from '#app/lib/lang';
import type { Scene, SceneGoal } from '#app/lib/tutor/types';
import { MarkedModel } from './model-mark';
import { QuietButton } from './quiet-button';
import type { TalkEntry } from './talk-state';

export function useReaderLang(): ExplainLang {
  const { i18n } = useTranslation('talk');
  return EXPLAIN_LANGS.find((lang) => lang === i18n.resolvedLanguage) ?? 'en';
}

export interface TalkOfferProps {
  scene: Scene;
  unread: boolean;
  onStart: () => void;
  onWritten: () => void;
}

export function TalkOffer({ scene, unread, onStart, onWritten }: TalkOfferProps) {
  const { t } = useTranslation('explain');
  const reader = useReaderLang();
  const name = scene.partner.name;
  return (
    <section>
      <h2 className="font-display text-lg font-semibold tracking-tight">{t('talkTitle', { name })}</h2>
      <p className="mt-1">{scene.setting[reader]}</p>
      <p className="mt-2 text-sm text-muted-foreground">{t('talkBody', { name })}</p>
      <div className="mt-3">
        <MarkedModel unread={unread} />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1">
        <Button type="button" className="min-h-11" onClick={onStart}>
          {t('talkStart')}
        </Button>
        <QuietButton onClick={onWritten}>{t('talkWritten')}</QuietButton>
      </div>
    </section>
  );
}

export function TalkGoal({ scene, unread }: { scene: Scene; unread: boolean }) {
  const { t } = useTranslation('talk');
  const reader = useReaderLang();
  return (
    <div>
      <p className="text-xs text-muted-foreground">{t('goal')}</p>
      <p className="text-lg">{scene.setting[reader]}</p>
      <div className="mt-2">
        <MarkedModel unread={unread} />
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{t('mark')}</p>
    </div>
  );
}

export interface GoalPhrasesProps {
  scene: Scene;
  used: string[];
  onUse: (line: string) => void;
}

export function GoalPhrases({ scene, used, onUse }: GoalPhrasesProps) {
  const { t } = useTranslation('talk');
  const reader = useReaderLang();
  return (
    <div>
      <h2 className="text-sm font-semibold">{t('phrases')}</h2>
      <ul className="mt-2 divide-y border-y">
        {scene.goals.map((goal) => {
          const isUsed = used.includes(goal.id);
          return (
            <li key={goal.id} className="flex items-center gap-3 py-1">
              <span aria-hidden="true" className="grid size-4.5 shrink-0 place-items-center rounded-sm border">
                {isUsed && <Check className="size-3.5" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-muted-foreground">{goal.say[reader]}</span>
                <span lang={scene.lang} className="block font-mono">
                  {goal.model}
                </span>
                {isUsed && <span className="sr-only">{t('phraseUsed')}</span>}
              </span>
              <QuietButton onClick={() => onUse(goal.model)}>{t('useLine')}</QuietButton>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export interface ScriptProps {
  scene: Scene;
  entries: TalkEntry[];
  isWaiting: boolean;
}

/** A script, name and line, no bubbles. */
export function Script({ scene, entries, isWaiting }: ScriptProps) {
  const { t } = useTranslation('talk');
  const { name } = scene.partner;
  const partner = (
    <p className="flex items-center gap-1.5 text-xs font-semibold">
      {name}
      <Cpu className="size-3.5" aria-hidden="true" />
      <span className="sr-only">{t('word:sourceAi')}</span>
    </p>
  );
  return (
    <ol className="space-y-4">
      {entries.map((entry) => {
        if (entry.kind === 'aside') {
          const key = entry.aside === 'language-question' ? 'explain:talkAboutLanguage' : 'explain:talkOffScene';
          return (
            <li key={entry.id} className="text-sm text-muted-foreground">
              {t(key, { name })}
            </li>
          );
        }
        return (
          <li key={entry.id}>
            {entry.kind === 'partner' && partner}
            {entry.kind === 'learner' && <p className="text-xs font-semibold">{t('you')}</p>}
            <p lang={scene.lang} className={entry.kind === 'learner' ? 'font-mono text-lg' : 'text-lg'}>
              {entry.text}
            </p>
          </li>
        );
      })}
      {isWaiting && (
        <li>
          {partner}
          <output className="block text-sm text-muted-foreground">{t('writing')}</output>
        </li>
      )}
    </ol>
  );
}

function GoalList({ goals, scene, withLine }: { goals: SceneGoal[]; scene: Scene; withLine: boolean }) {
  const { t } = useTranslation('talk');
  const reader = useReaderLang();
  return (
    <ul className="divide-y border-b">
      {goals.map((goal) => (
        <li key={goal.id} className="py-3">
          <p className="text-sm text-muted-foreground">{goal.say[reader]}</p>
          {withLine && <p className="mt-1 text-xs text-muted-foreground">{t('lineFor')}</p>}
          <p lang={scene.lang} className="font-mono">
            {goal.model}
          </p>
        </li>
      ))}
    </ul>
  );
}

export function TalkEnd({ scene, used, onAgain }: { scene: Scene; used: string[]; onAgain: () => void }) {
  const { t } = useTranslation('talk');
  const done = scene.goals.filter((goal) => used.includes(goal.id));
  const rest = scene.goals.filter((goal) => !used.includes(goal.id));
  return (
    <section className="space-y-4 border-t pt-4">
      <h2 className="font-display text-2xl font-semibold tracking-tight">
        {t('endTitle', { used: done.length, total: scene.goals.length })}
      </h2>
      {done.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold">{t('endUsed')}</h3>
          <GoalList goals={done} scene={scene} withLine={false} />
        </div>
      )}
      {rest.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold">{t('endTry')}</h3>
          <GoalList goals={rest} scene={scene} withLine />
        </div>
      )}
      <Button type="button" variant="outline" className="min-h-11" onClick={onAgain}>
        {t('again')}
      </Button>
    </section>
  );
}
