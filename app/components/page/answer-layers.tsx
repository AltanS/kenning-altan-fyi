import { useTranslation } from 'react-i18next';

import { GuessOffer } from '#app/components/page/guess-offer';
import { OwnSource } from '#app/components/page/source-mark';
import { DeviceLayer, GuessLayer, ListLayer } from '#app/components/page/word-layers';
import type { WordAnswer } from '#app/lib/dictionary/contracts';
import { listKey } from '#app/lib/dictionary/lexicon';
import { addedLayers } from '#app/lib/page/learner-word';

export interface AnswerLayersProps {
  answer: WordAnswer;
  /** An engine that can guess the word is here now. Look it up again. */
  onArrived: () => void;
}

/** All that this device says about a word that was tapped in its sentence: the list, the reader's own file, the guess. */
export function AnswerLayers({ answer, onArrived }: AnswerLayersProps) {
  const { t } = useTranslation('word');
  const { surface, layers, lang, into, forms } = answer;
  const list = layers.filter((layer) => layer.source === 'list');
  const { device, guess } = addedLayers(answer);
  const isListed = list.some((layer) => listKey(layer.lemma, lang) === listKey(surface, lang));
  return (
    <>
      {forms.length === 0 && !isListed && <p className="mt-2 text-sm">{t('formNotInTable', { word: surface })}</p>}
      {list.map((layer, index) => (
        <ListLayer key={`${layer.pos} ${layer.lemma}`} layer={layer} answer={answer} isFirst={index === 0} />
      ))}
      {list.length > 0 && <OwnSource className="mt-3" />}
      {device !== null && <DeviceLayer layer={device} into={into} className="mt-3 border-t pt-3" />}
      {guess !== null && (
        <GuessLayer
          layer={guess}
          into={into}
          className={list.length > 0 || device !== null ? 'mt-3 border-t pt-3' : 'mt-2'}
        />
      )}
      {layers.length === 0 && <GuessOffer direction={{ from: lang, to: into }} onArrived={onArrived} />}
    </>
  );
}
