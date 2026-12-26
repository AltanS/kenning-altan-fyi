/**
 * What the model reads. The system text is the same for the whole talk, so the runtime keeps it in its cache. What
 * changes stands in a note behind the last line of the learner, and it is gone from the next request: a used line
 * leaves the prompt, and only a few tokens are read again.
 */
import type { ChatMessage } from '#app/lib/ai/contracts';
import type { TalkCard, TalkState } from '#app/lib/ai/features/talk/state';
import type { Lang } from '#app/lib/lang';
import type { Address } from '#app/lib/tutor/types';

export const TALK_LIMITS = { maxTokens: 60, temperature: 0.3, againTemperature: 0.7, historyTurns: 8 } as const;

const ADDRESS = {
  Sie: ' Du sagst "Sie".',
  du: ' Du sagst "du".',
  usted: ' Tratas a la otra persona de usted.',
  tú: ' Tratas a la otra persona de tú.',
  siz: ' Karşındaki kişiye "siz" dersin.',
  sen: ' Karşındaki kişiye "sen" dersin.',
  you: '',
} satisfies Record<Address, string>;

interface SystemParts {
  role: string;
  address: string;
  facts: string;
  unknown: string;
}

const SYSTEM = {
  de: ({
    role,
    address,
    facts,
    unknown,
  }) => `Du spielst eine Rolle: ${role}. Du sprichst mit jemandem, der Deutsch lernt.${address}

Das weißt du:
${facts}

Antworte immer nur mit deinem nächsten Satz, auf Deutsch. Höchstens zwei kurze Sätze und höchstens eine Frage.
Antworte zuerst auf das, was die andere Person gerade gesagt hat. Eine kurze, freundliche Reaktion allein reicht auch.
Frag nie nach etwas, was die andere Person gerade gesagt hat.
Preise und Zeiten nimmst du genau so, wie sie oben stehen. Rechne nichts zusammen. Was oben nicht steht, weißt du nicht: "${unknown}"
Sprich nicht über die Sprache der anderen Person.
Hinter dem letzten Satz der anderen Person steht eine Notiz in Klammern. Halte dich daran und sprich nie über sie.`,
  en: ({
    role,
    address,
    facts,
    unknown,
  }) => `You play this role: ${role}. You talk to somebody who is learning English.${address}

What you know:
${facts}

Always answer only with your next line, in English. At most two short sentences and at most one question.
First answer what the other person has just said. A short, friendly reaction alone is enough too.
Never ask about something that the other person has just told you.
Use prices and times exactly as they are written above. Do not add anything up. What is not written above, you do not know: "${unknown}"
Do not talk about the language of the other person.
Behind the last line of the other person there is a note in brackets. Follow it and never talk about it.`,
  es: ({
    role,
    address,
    facts,
    unknown,
  }) => `Haces este papel: ${role}. Hablas con una persona que aprende español.${address}

Lo que sabes:
${facts}

Responde siempre solo con tu próxima frase, en español. Como máximo dos frases cortas y una pregunta.
Primero responde a lo que la otra persona acaba de decir. También basta con una reacción corta y amable.
Nunca preguntes por algo que la otra persona acaba de decir.
Los precios y las horas los dices exactamente como están escritos arriba. No sumes nada. Lo que no está escrito arriba, no lo sabes: "${unknown}"
No hables del idioma de la otra persona.
Detrás de la última frase de la otra persona hay una nota entre paréntesis. Síguela y nunca hables de ella.`,
  tr: ({ role, address, facts, unknown }) => `Rolün: ${role}. Türkçe öğrenen biriyle konuşuyorsun.${address}

Bildiklerin:
${facts}

Her zaman yalnızca bir sonraki cümleni söyle, Türkçe olarak. En fazla iki kısa cümle ve en fazla bir soru.
Önce karşındaki kişinin az önce söylediğine cevap ver. Kısa ve sıcak bir tepki tek başına da yeter.
Karşındaki kişinin az önce söylediği bir şeyi asla sorma.
Fiyatları ve saatleri aynen yukarıda yazdığı gibi kullan. Hiçbir şeyi toplama. Yukarıda yazmayan bir şeyi bilmiyorsun: "${unknown}"
Karşındaki kişinin dili hakkında konuşma.
Karşındaki kişinin son cümlesinin arkasında parantez içinde bir not var. Ona uy ve ondan hiç söz etme.`,
} satisfies Record<Lang, (parts: SystemParts) => string>;

interface NoteWords {
  note: string;
  settled: string;
  noMore: string;
  avoid: string;
  say: string;
  fits: string;
  remark: string;
  told: string;
}

const NOTE = {
  de: {
    note: 'Notiz',
    settled: 'Schon klar:',
    noMore: 'Frag nicht noch einmal danach.',
    avoid: 'Sag das nicht:',
    say: 'Geh zuerst darauf ein, zum Beispiel so:',
    fits: 'Das kannst du jetzt sagen, wenn es passt:',
    told: 'Reagiere zuerst kurz und freundlich auf diesen Satz.',
    remark: 'Reagiere nur auf diesen Satz, kurz und freundlich. Stell keine Frage und sag nichts aus der Liste oben.',
  },
  en: {
    note: 'Note',
    settled: 'Already clear:',
    noMore: 'Do not ask about it again.',
    avoid: 'Do not say:',
    say: 'First reply to that, for example:',
    fits: 'You can say this now, if it fits:',
    told: 'First react to this sentence, short and friendly.',
    remark: 'React only to this sentence, short and friendly. Ask nothing and say nothing from the list above.',
  },
  es: {
    note: 'Nota',
    settled: 'Ya está claro:',
    noMore: 'No vuelvas a preguntar por eso.',
    avoid: 'No digas:',
    say: 'Primero responde a eso, por ejemplo así:',
    fits: 'Puedes decir esto ahora, si va bien:',
    told: 'Primero reacciona a esta frase, de forma corta y amable.',
    remark:
      'Reacciona solo a esta frase, de forma corta y amable. No preguntes nada y no digas nada de la lista de arriba.',
  },
  tr: {
    note: 'Not',
    settled: 'Artık belli:',
    noMore: 'Bunu bir daha sorma.',
    avoid: 'Şunu söyleme:',
    say: 'Önce buna karşılık ver, örneğin:',
    fits: 'Uygunsa şimdi bunu söyleyebilirsin:',
    told: 'Önce bu cümleye kısa ve sıcak bir tepki ver.',
    remark: 'Yalnızca bu cümleye tepki ver, kısa ve sıcak. Soru sorma ve yukarıdaki listeden bir şey söyleme.',
  },
} satisfies Record<Lang, NoteWords>;

const START = {
  de: '(Das Gespräch beginnt.)',
  en: '(The conversation starts.)',
  es: '(Empieza la conversación.)',
  tr: '(Konuşma başlıyor.)',
} satisfies Record<Lang, string>;

export function systemText(card: TalkCard, address: Address): string {
  const { lang, role, facts, unknown } = card;
  return SYSTEM[lang]({ role, address: ADDRESS[address], unknown, facts: facts.map((fact) => `- ${fact}`).join('\n') });
}

export interface Hints {
  /** One sentence for each settled answer. */
  settled: string[];
  /** The author's replies to what the learner has just settled. */
  sayings: string[];
  /** Lines of the card that fit now. A line that was used is not among them. */
  lines: string[];
  /**
   * 'remark': the learner's line has nothing to do with the scene, so no line of the card fits. 'told': it settles
   * something that the author wrote no reply for.
   */
  react: 'remark' | 'told' | null;
  /** What the guards refused a moment ago. */
  refused: string | null;
}

const quoted = (texts: string[]) => texts.map((text) => `"${text}"`).join(' / ');

function noteText(lang: Lang, { settled, sayings, lines, react, refused }: Hints): string {
  const words = NOTE[lang];
  const parts = [
    settled.length > 0 && `${words.settled} ${settled.join(' ')} ${words.noMore}`,
    react !== null && words[react],
    sayings.length > 0 && `${words.say} ${quoted(sayings)}`,
    refused !== null && `${words.avoid} "${refused}"`,
    lines.length > 0 && `${words.fits} ${quoted(lines)}`,
  ].filter(Boolean);
  return parts.length === 0 ? '' : `\n\n(${words.note}: ${parts.join(' ')})`;
}

/** The lines so far, the last one with the note. The start turn and the opening always stay, so the cache holds. */
export function messagesOf({ card, state, hints }: { card: TalkCard; state: TalkState; hints: Hints }): ChatMessage[] {
  const [opening, ...later] = state.lines;
  const recent = later.slice(-(2 * TALK_LIMITS.historyTurns + 1));
  // A partner line without the learner's line before it would put two model turns in a row.
  const shown = recent[0]?.who === 'partner' ? recent.slice(1) : recent;
  const last = shown.length - 1;
  return [
    { role: 'user', content: START[card.lang] },
    { role: 'assistant', content: opening?.text ?? card.opening },
    ...shown.map(({ who, text }, index): ChatMessage => {
      if (who === 'partner') return { role: 'assistant', content: text };
      return { role: 'user', content: index === last ? text + noteText(card.lang, hints) : text };
    }),
  ];
}
