/** The lines of a talk, as a page of a play: a name, a line, a name, a line. No bubbles. */
import { Cpu } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Lang } from '#app/lib/lang';
import type { TalkEntry } from './talk-state';

type Partner = Pick<TalkScriptProps, 'partner' | 'playedBy'>;

/** The name of the other person, with the sign of a model beside it. */
function PartnerName({ partner, playedBy }: Partner) {
  return (
    <p className="flex items-center gap-1.5 text-xs font-semibold">
      <span className="min-w-0 wrap-anywhere">{partner}</span>
      <Cpu className="size-3.5 shrink-0" aria-hidden="true" />
      {playedBy !== partner && <span className="sr-only"> ({playedBy})</span>}
    </p>
  );
}

function ScriptEntry({ entry, partner, playedBy, lang }: Partner & { entry: TalkEntry; lang: Lang }) {
  const { t } = useTranslation(['talk', 'explain']);
  switch (entry.kind) {
    case 'aside': {
      const text =
        entry.aside === 'language-question' ?
          t('explain:talkAboutLanguage', { name: partner })
        : t('explain:talkOffScene', { name: partner });
      return <p className="text-sm text-muted-foreground">{text}</p>;
    }
    case 'learner':
      return (
        <>
          <p className="text-xs font-semibold">{t('you')}</p>
          <p lang={lang} className="mt-0.5 font-mono text-lg leading-snug wrap-anywhere">
            {entry.text}
          </p>
        </>
      );
    case 'partner':
      return (
        <>
          <PartnerName partner={partner} playedBy={playedBy} />
          <p lang={lang} className="mt-0.5 text-lg leading-snug wrap-anywhere">
            {entry.text}
          </p>
        </>
      );
  }
}

export interface TalkScriptProps {
  entries: readonly TalkEntry[];
  /** The name in the scene, or the name of the model in a free talk. */
  partner: string;
  /** The name of the model. Said aloud beside the name of a person in a scene. */
  playedBy: string;
  lang: Lang;
  isWaiting?: boolean;
}

export function TalkScript({ entries, partner, playedBy, lang, isWaiting = false }: TalkScriptProps) {
  const { t } = useTranslation('talk');
  return (
    <ol aria-label={t('scriptLabel')} aria-live="polite" className="space-y-5">
      {entries.map((entry) => (
        <li key={entry.id}>
          <ScriptEntry entry={entry} partner={partner} playedBy={playedBy} lang={lang} />
        </li>
      ))}
      {isWaiting && (
        <li>
          <PartnerName partner={partner} playedBy={playedBy} />
          <p className="text-sm text-muted-foreground">{t('writing')}</p>
        </li>
      )}
    </ol>
  );
}
