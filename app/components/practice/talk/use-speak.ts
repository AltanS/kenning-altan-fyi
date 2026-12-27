import { useEffect, useRef, useState } from 'react';

import { useTutorServices } from '#app/components/model/tutor-services';
import { SpeechInError } from '#app/lib/ai/speech-in';
import type { SpeechIn } from '#app/lib/ai/tutor/contracts';
import type { Lang } from '#app/lib/lang';
import { reportError } from '#app/lib/report-error';

export type SpeakState =
  | 'quiet'
  /** The browser has no file for this language yet, and the learner is asked. */
  | 'offered'
  | 'getting'
  | 'not-got'
  | 'listening'
  /** Something was heard. It waits in the field. */
  | 'heard'
  | 'nothing'
  | 'denied';

export interface Speak {
  /** false: no button. The browser cannot do it on this device, or may not use the microphone. */
  canSpeak: boolean;
  state: SpeakState;
  /** The button of the microphone: starts, or stops and leaves what was heard in the field. */
  toggle: () => void;
  getFile: () => void;
  /** The learner writes or sends, so what stood under the field is over. */
  clear: () => void;
}

export interface UseSpeakOptions {
  lang: Lang;
  line: string;
  onHeard: (line: string) => void;
}

/** Speaking into the field. It only fills the field: the learner reads it, changes it and sends it. */
export function useSpeak({ lang, line, onHeard }: UseSpeakOptions): Speak {
  const { speechIn } = useTutorServices();
  const [status, setStatus] = useState<Awaited<ReturnType<SpeechIn['status']>>>('no');
  const [state, setState] = useState<SpeakState>('quiet');
  const work = useRef<AbortController | null>(null);

  useEffect(() => {
    let isCurrent = true;
    speechIn
      .status(lang)
      .then((found) => isCurrent && setStatus(found))
      .catch((cause: Error) => reportError(cause, { operation: 'speech-status', lang }));
    return () => {
      isCurrent = false;
      work.current?.abort();
    };
  }, [speechIn, lang]);

  async function listen(): Promise<void> {
    const controller = new AbortController();
    work.current = controller;
    // What stands in the field stays, and the new words come after it.
    const before = line.trim() === '' ? '' : `${line.trim()} `;
    setState('listening');
    try {
      const text = await speechIn.listen(lang, {
        signal: controller.signal,
        onPartial: (heard) => onHeard(before + heard),
      });
      if (text !== '') onHeard(before + text);
      setState(text === '' ? 'nothing' : 'heard');
    } catch (cause) {
      if (cause instanceof SpeechInError && cause.reason === 'denied') return setState('denied');
      reportError(cause, { operation: 'speech-listen', lang });
      setState('nothing');
    }
  }

  async function getFile(): Promise<void> {
    const controller = new AbortController();
    work.current = controller;
    setState('getting');
    try {
      await speechIn.prepare(lang, { signal: controller.signal });
      setStatus('ready');
      setState('quiet');
    } catch (cause) {
      if (controller.signal.aborted) return;
      reportError(cause, { operation: 'speech-file', lang });
      setState('not-got');
    }
  }

  function toggle(): void {
    if (state === 'listening') return work.current?.abort();
    if (status === 'needs-download') return setState('offered');
    void listen();
  }

  return {
    canSpeak: status !== 'no' && state !== 'denied',
    state,
    toggle,
    getFile: () => void getFile(),
    clear: () => setState((now) => (now === 'heard' || now === 'nothing' ? 'quiet' : now)),
  };
}
