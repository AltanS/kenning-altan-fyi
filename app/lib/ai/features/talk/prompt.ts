/**
 * What the model reads. The system text holds everything the partner knows and stays the same for the whole talk, so
 * the runtime keeps it in its cache. A note stands behind the last line of the learner and is gone from the next
 * request.
 */
import type { ChatMessage, TalkLine } from '#app/lib/ai/contracts';
import type { TalkCard } from '#app/lib/ai/features/talk/state';
import type { Lang } from '#app/lib/lang';
import type { Address } from '#app/lib/tutor/types';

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
  /** '' in English, which has one "you". */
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

Antworte auf den letzten Satz der anderen Person mit einem kurzen, einfachen Satz. Stell keine Frage.
Fragt sie etwas, dann nimm die Antwort aus der Liste. Steht die Antwort dort nicht, sag: "${unknown}"
Möchte sie etwas, dann geh genau darauf ein.
Erzählt sie etwas, dann reagiere freundlich und passend darauf. Erfinde nichts über dich und nichts über den Ort.`,
  en: ({ role, facts, unknown }) => `You play this role: ${role}. You talk to somebody who is learning English.

What you know:
${facts}

Answer the last line of the other person with one short, simple sentence. Do not ask anything.
If they ask something, take the answer from the list. If the answer is not there, say: "${unknown}"
If they want something, reply to exactly that.
If they tell you something, react to it in a friendly and fitting way. Invent nothing about yourself or the place.`,
  es: ({
    role,
    address,
    facts,
    unknown,
  }) => `Haces este papel: ${role}. Hablas con una persona que aprende español.${address}

Lo que sabes:
${facts}

Responde a la última frase de la otra persona con una sola frase corta y sencilla. No preguntes nada.
Si pregunta algo, toma la respuesta de la lista. Si la respuesta no está ahí, di: "${unknown}"
Si quiere algo, responde justo a eso.
Si cuenta algo, reacciona de forma amable y adecuada. No inventes nada sobre ti ni sobre el lugar.`,
  tr: ({ role, address, facts, unknown }) => `Rolün: ${role}. Türkçe öğrenen biriyle konuşuyorsun.${address}

Bildiklerin:
${facts}

Karşındaki kişinin son cümlesine tek bir kısa ve basit cümleyle cevap ver. Soru sorma.
Bir şey soruyorsa cevabı listeden al. Cevap orada yoksa şunu söyle: "${unknown}"
Bir şey istiyorsa tam olarak ona karşılık ver.
Bir şey anlatıyorsa ona sıcak ve uygun bir tepki ver. Kendin ya da yer hakkında bir şey uydurma.`,
} satisfies Record<Lang, (parts: SystemParts) => string>;

interface NoteWords {
  react: string;
  avoid: string;
  helps: string;
}

const NOTE = {
  de: {
    react: 'Reagiere nur auf diesen Satz, kurz und freundlich. Sag nichts aus der Liste.',
    avoid: 'Sag das nicht:',
    helps: 'Vielleicht hilft das:',
  },
  en: {
    react: 'React only to this sentence, short and friendly. Say nothing from the list.',
    avoid: 'Do not say:',
    helps: 'Maybe this helps:',
  },
  es: {
    react: 'Reacciona solo a esta frase, de forma corta y amable. No digas nada de la lista.',
    avoid: 'No digas:',
    helps: 'Quizá ayuda esto:',
  },
  tr: {
    react: 'Yalnızca bu cümleye tepki ver, kısa ve sıcak. Listeden bir şey söyleme.',
    avoid: 'Şunu söyleme:',
    helps: 'Belki şu yardımcı olur:',
  },
} satisfies Record<Lang, NoteWords>;

export const START = {
  de: '(Das Gespräch beginnt.)',
  en: '(The conversation starts.)',
  es: '(Empieza la conversación.)',
  tr: '(Konuşma başlıyor.)',
} satisfies Record<Lang, string>;

export function systemText(card: TalkCard, address: Address): string {
  const { lang, role, facts, knows = [], unknown } = card;
  const list = [...facts, ...knows].map((fact) => `- ${fact}`).join('\n');
  return SYSTEM[lang]({ role, address: ADDRESS[address], unknown, facts: list });
}

export interface NoteParts {
  lang: Lang;
  /** The line is to be reacted to, and no fact belongs in the answer. */
  isReaction: boolean;
  /** What the card says about the thing in question, for the second try. */
  near: readonly string[];
  /** What the guards refused a moment ago. Empty when the model said nothing. */
  refused: string | null;
}

/** '' when there is nothing to note. */
export function noteText({ lang, isReaction, near, refused }: NoteParts): string {
  const words = NOTE[lang];
  const parts: string[] = [];
  if (isReaction) parts.push(words.react);
  if (near.length > 0) parts.push(`${words.helps} ${near.map((fact) => `"${fact}"`).join(' / ')}`);
  if (near.length === 0 && refused !== null && refused !== '') parts.push(`${words.avoid} "${refused}"`);
  return parts.join(' ');
}

export interface TalkSoFar {
  lang: Lang;
  /** The opening of the partner first. */
  lines: readonly TalkLine[];
  /** Behind the last line of the learner, each one in brackets. They are gone from the next request. */
  notes: readonly string[];
  /** Older lines of the learner than these are left out. */
  historyTurns: number;
}

/** The lines so far, the last one with its notes. The start turn and the opening always stay, so the cache holds. */
export function messagesOf({ lang, lines, notes, historyTurns }: TalkSoFar): ChatMessage[] {
  const [opening, ...later] = lines;
  const recent = later.slice(-(2 * historyTurns + 1));
  // A partner line without the learner's line before it would put two model turns in a row.
  const shown = recent[0]?.who === 'partner' ? recent.slice(1) : recent;
  const last = shown.length - 1;
  return [
    { role: 'user', content: START[lang] },
    ...(opening === undefined ? [] : [{ role: 'assistant', content: opening.text } as const]),
    ...shown.map(({ who, text }, index): ChatMessage => {
      if (who === 'partner') return { role: 'assistant', content: text };
      const behind = index === last && notes.length > 0 ? `\n\n${notes.map((note) => `(${note})`).join(' ')}` : '';
      return { role: 'user', content: text + behind };
    }),
  ];
}
