/** The learner's line. Enter sends it, Shift and Enter makes a new line. */
import type { FormEvent, RefObject } from 'react';
import { Mic, Square } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { PlaceLine, type ModelWho } from '#app/components/model/model-line';
import { QuietButton } from '#app/components/model/quiet-button';
import { Button } from '#app/components/ui/button';
import type { Lang } from '#app/lib/lang';
import { SpeakNote } from './speak-note';
import { useSpeak } from './use-speak';

/** The talk takes no longer line. */
const LINE_LENGTH = 300;
/** The count comes only when it gets tight. */
const COUNTED = 40;

export interface TalkLineFormProps {
  lang: Lang;
  /** The name of that language in the interface. */
  language: string;
  who: ModelWho;
  line: string;
  turn: { n: number; total: number };
  isWaiting: boolean;
  fieldRef: RefObject<HTMLTextAreaElement | null>;
  onWrite: (line: string) => void;
  onSend: () => void;
  onFinish: () => void;
}

export function TalkLineForm(props: TalkLineFormProps) {
  const { lang, language, who, line, turn, isWaiting, fieldRef, onWrite, onSend, onFinish } = props;
  const { t } = useTranslation(['talk', 'tutor']);
  const speak = useSpeak({ lang, line, onHeard: onWrite });
  const isListening = speak.state === 'listening';
  const left = LINE_LENGTH - line.length;

  function send(event?: FormEvent): void {
    event?.preventDefault();
    fieldRef.current?.focus();
    if (isListening) return;
    speak.clear();
    onSend();
  }

  function getFile(): void {
    speak.getFile();
    // The button goes away with the tap, and the learner can write until the file is there.
    fieldRef.current?.focus();
  }

  return (
    <form onSubmit={send} className="mt-6 scroll-mb-4 border-t pt-3">
      <PlaceLine who={who} />
      <div className="mt-2 flex items-end gap-2">
        <label className="block min-w-0 flex-1 text-xs text-muted-foreground">
          {t('talk:inputLabel', { language })}
          <textarea
            ref={fieldRef}
            rows={1}
            lang={lang}
            value={line}
            maxLength={LINE_LENGTH}
            readOnly={isListening}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="send"
            onChange={(event) => {
              speak.clear();
              onWrite(event.target.value);
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              send();
            }}
            className="mt-1 block field-sizing-content min-h-11 w-full min-w-0 resize-none rounded-md border border-input bg-transparent px-3 py-2 font-mono text-base text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
          />
        </label>
        {speak.canSpeak && (
          // A phone has the microphone on its keyboard.
          <Button
            type="button"
            variant="outline"
            className="size-11 px-0 max-sm:hidden"
            aria-label={isListening ? t('tutor:talk.speakStop') : t('tutor:talk.speak')}
            disabled={speak.state === 'getting'}
            onClick={() => {
              speak.toggle();
              // What was heard stands in the field, to be read and changed there.
              if (isListening) fieldRef.current?.focus();
            }}
          >
            {isListening ?
              <Square aria-hidden="true" className="size-4.5" />
            : <Mic aria-hidden="true" className="size-4.5" />}
          </Button>
        )}
        <Button type="submit" className="h-11 px-4" disabled={isWaiting || isListening}>
          {t('talk:send')}
        </Button>
      </div>
      <div aria-live="polite" className={speak.state === 'quiet' ? undefined : 'mt-2 text-sm'}>
        <SpeakNote state={speak.state} language={language} onGetFile={getFile} />
      </div>
      <div className="mt-1 flex items-center justify-between gap-4 text-xs text-muted-foreground tabular-nums">
        <p>{t('talk:turn', turn)}</p>
        <p aria-live="polite" className="ml-auto">
          {left <= COUNTED && t('tutor:ask.left', { count: left })}
        </p>
        <QuietButton onClick={onFinish}>{t('talk:finish')}</QuietButton>
      </div>
    </form>
  );
}
