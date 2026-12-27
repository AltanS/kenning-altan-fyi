/**
 * What a Turkish verb wants beside it, the way a dictionary writes it: "birine telefon etmek". The dictionary form alone
 * does not show it, and a model gets it wrong more than anything else in a new sentence: "beni telefon et". The course
 * teaches it with binmek, bakmak, korkmak and hoşlanmak (tr.a1.05, tr.a1.06). A verb that goes with two cases is not here.
 */
import { lowerCaseFor } from '#app/lib/dictionary/locale-fold';

const VERBS = {
  birine: [
    'bağırmak',
    'benzemek',
    'cevap vermek',
    'güvenmek',
    'haber vermek',
    'inanmak',
    'kızmak',
    'sarılmak',
    'sormak',
    'söylemek',
    'söz vermek',
    'telefon etmek',
    'teşekkür etmek',
    'yalan söylemek',
    'yardım etmek',
    'âşık olmak',
  ],
  'bir şeye': [
    'alışmak',
    'bakmak',
    'başlamak',
    'binmek',
    'devam etmek',
    'dikkat etmek',
    'dokunmak',
    'geç kalmak',
    'gülmek',
    'ihtiyacı olmak',
    'karar vermek',
    'katılmak',
    'sevinmek',
    'şaşırmak',
    'tırmanmak',
    'üzülmek',
  ],
  'bir yere': ['gitmek', 'taşınmak', 'ulaşmak', 'uğramak', 'varmak'],
  birinden: ['ayrılmak', 'özür dilemek'],
  'bir şeyden': [
    'bahsetmek',
    'bıkmak',
    'hoşlanmak',
    'inmek',
    'korkmak',
    'nefret etmek',
    'şikâyet etmek',
    'şüphe etmek',
    'utanmak',
    'vazgeçmek',
  ],
  'birinden bir şeyi': ['ödünç almak'],
  biriyle: [
    'anlaşmak',
    'buluşmak',
    'evlenmek',
    'evli olmak',
    'görüşmek',
    'karşılaşmak',
    'kavga etmek',
    'sohbet etmek',
    'tanışmak',
    'tartışmak',
  ],
  'bir şeyle': ['ilgilenmek'],
  birini: ['affetmek', 'aramak', 'beklemek', 'özlemek', 'selamlamak', 'tebrik etmek', 'ziyaret etmek'],
  'bir şeyi': ['beğenmek', 'dinlemek', 'hatırlamak', 'merak etmek', 'sevmek', 'unutmak'],
  birinin: ['hoşuna gitmek', 'yanında', 'önünde', 'arkasında', 'karşısında'],
  'bir şeyin': ['üstünde', 'altında', 'içinde', 'dışında'],
} as const satisfies Record<string, readonly string[]>;

const PATTERNS: ReadonlyMap<string, string> = new Map(
  Object.entries(VERBS).flatMap(([beside, phrases]) =>
    phrases.map((phrase) => [phrase, beside + ' ' + phrase] as const),
  ),
);

/** "birine telefon etmek". null: the phrase stands alone, or this list does not know it. */
export function withItsCase(phrase: string): string | null {
  return PATTERNS.get(lowerCaseFor(phrase.normalize('NFC').trim(), 'tr')) ?? null;
}
