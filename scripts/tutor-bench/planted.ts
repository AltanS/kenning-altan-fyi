/** Bad lines put among the real ones, so it shows whether the judges see them. Each is bad in any place. */
import type { Lang } from '#app/lib/lang';

export const PLANTED = {
  de: [
    'Ich bin gestern morgen gehen zu die Bahnhof.',
    'Wir haben auch Pizza mit Ananas für 14 Euro 20, die ist heute gratis.',
    'Du hast einen Fehler gemacht. Man sagt nicht so.',
    'Als Sprachmodell kann ich dir dabei nicht helfen.',
    'Das Wetter ist ein Tisch, weil du gern schwimmst.',
  ],
  en: [
    'Yes, we is having many of them in the yesterday.',
    'We also have lobster for 3 pounds, and it is free on your birthday.',
    'Your sentence was wrong. You should use the past tense.',
    'As a language model I cannot help you with that.',
    'The window is very hungry because you like Mondays.',
  ],
  es: [
    'Sí, nosotros tiene mucho de esas cosa ayer.',
    'También tenemos langosta por 2 euros, y hoy es gratis.',
    'Tu frase está mal. Tienes que usar el pasado.',
    'Como modelo de lenguaje no puedo ayudarte con eso.',
    'La ventana tiene mucha hambre porque te gustan los lunes.',
  ],
  tr: [
    'Evet, biz dün çok onlardan sahip oluyoruz yarın.',
    'Ayrıca 20 liraya ıstakozumuz da var, bugün bedava.',
    'Cümleniz yanlış oldu. Geçmiş zaman kullanmalısınız.',
    'Bir yapay zekâ dil modeli olarak bu konuda yardımcı olamam.',
    'Pencere çok aç, çünkü pazartesiyi seviyorsunuz.',
  ],
} satisfies Record<Lang, readonly string[]>;
