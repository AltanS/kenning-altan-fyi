/** The 44 px icon buttons of an answer: listen, copy, and the shape they share. */
import { Copy, Square, Volume2 } from 'lucide-react';
import { useEffect, useState, type ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Button } from '#app/components/ui/button';
import { copyText } from '#app/lib/copy-text';
import { languageName } from '#app/lib/dictionary/languages';
import type { Lang } from '#app/lib/lang';
import { usePageServices } from '#app/lib/page/services';
import { reportError } from '#app/lib/report-error';
import { cn } from '#app/lib/utils';

export function IconButton({ className, ...props }: ComponentProps<typeof Button>) {
  return <Button type="button" variant="ghost" size="icon" className={cn('size-11', className)} {...props} />;
}

/** A label names what its button acts on. Of a long text the start is enough. */
const NAMED = 60;

function nameOf(text: string): string {
  const letters = Array.from(text.replaceAll(/\s+/gu, ' ').trim());
  return letters.length <= NAMED ? letters.join('') : `${letters.slice(0, NAMED).join('').trimEnd()}...`;
}

export function CopyButton({ text }: { text: string }) {
  const { t } = useTranslation('translate');
  const copy = async (): Promise<void> => {
    if (await copyText(text)) {
      toast.success(t('copied'));
      return;
    }
    toast.error(t('copyFailed'));
  };
  return (
    <IconButton aria-label={t('copy', { text: nameOf(text) })} onClick={() => void copy()}>
      <Copy className="size-4.5" aria-hidden="true" />
    </IconButton>
  );
}

/** Reads aloud with a voice of the device. A device without one says so, and nothing is sent to find another. */
export function ListenButton({ text, lang }: { text: string; lang: Lang }) {
  const { t, i18n } = useTranslation('translate');
  const { speech } = usePageServices();
  const [isSpeaking, setIsSpeaking] = useState(false);

  // The voice stops when its text leaves the screen.
  useEffect(() => (isSpeaking ? () => speech.cancel() : undefined), [isSpeaking, speech]);

  const speak = async (): Promise<void> => {
    const voices = await speech.localVoices(lang);
    if (voices.length === 0) {
      toast(t('settings:voiceNone', { language: languageName(lang, i18n.language) }));
      return;
    }
    setIsSpeaking(true);
    try {
      await speech.speak(text, lang);
    } catch (cause) {
      reportError(cause, { operation: 'speak' });
    } finally {
      setIsSpeaking(false);
    }
  };

  if (isSpeaking) {
    return (
      <IconButton aria-label={t('stopListening')} onClick={() => speech.cancel()}>
        <Square className="size-4.5" aria-hidden="true" />
      </IconButton>
    );
  }
  return (
    <IconButton aria-label={t('listen', { text: nameOf(text) })} onClick={() => void speak()}>
      <Volume2 className="size-4.5" aria-hidden="true" />
    </IconButton>
  );
}
