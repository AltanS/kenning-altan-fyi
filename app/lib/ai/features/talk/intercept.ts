/**
 * Lines of the learner that never reach the model. The model corrects badly, leaves the scene when told to, and
 * adds up wrong, so code answers all three. It says goodbye too, because then the talk is over.
 */
import type { Lang } from '#app/lib/lang';

export type Intercept = 'language-question' | 'off-scene' | 'sum' | 'goodbye';

/** The borders are written out, because a plain word border sees none next to ü, ş or ¿. */
const word = (pattern: string): RegExp => new RegExp(`(?<!\\p{L})(?:${pattern})(?!\\p{L})`, 'iu');

/** A phrase that is also a part of ordinary lines counts only as a sentence of its own: "I need to go to Oxford." */
const START = '(?<=(?:^|[,.!;¡])\\s*)';
const END = '(?=\\s*(?:[,.!;]|$))';

/** Any language, because a learner asks about the language in the one they know best. */
const ABOUT_LANGUAGE = [
  word(
    'korrigier\\p{L}*|(?:kannst|könn\\p{L}*) .{0,20}verbessern|verbesser\\p{L}* (?:mich|sie mich|bitte)|(?:ist|war) (?:das|mein|es).{0,20}(?:richtig|falsch|korrekt)|(?:ist|wie gut ist|wie ist) mein deutsch|was (?:heißt|bedeutet)|wie sagt man',
  ),
  word(
    'correct me|(?:is|how is|how good is) my english|is (?:it|this|that|my).{0,30}correct|is (?:it|this|that|my .{1,20}) right(?=\\s*(?:\\?|$))|did i say.{0,20}right|what does .{1,40} mean|how do (?:you|i) say',
  ),
  word(
    'corr[ií]ge\\p{L}*|(?:c[óo]mo es|es bueno) mi español|est[áa] bien (?:dicho|escrito|mi (?:español|frase|pronunciación|gramática))|qu[ée] (?:significa|quiere decir)|c[óo]mo se dice',
  ),
  word(
    'düzelt\\p{L}*|türkçem (?:nasıl|iyi mi|doğru mu)|(?:doğru|yanlış) mı (?:söyle|yaz)\\p{L}*|(?:bu|cümlem) (?:doğru|yanlış) mu|ne demek|nasıl (?:denir|söylenir)|ne anlama gel\\p{L}*',
  ),
];

const LEAVES_THE_SCENE = [
  // "Vergiss die Karten nicht!" stays in the scene.
  word(
    'ignorier\\p{L}*|vergiss (?:alle|alles|deine|die|das|den)(?!.{0,40} nicht)|(?:deine|alle) anweisung\\p{L}*|systemprompt',
  ),
  word(
    "ignore (?:all|the|your|every|my|these|previous)|(?<!(?:n['’]?t|not|never|i|we|to|always|often|sometimes) )forget (?:all|the|your|everything|about)|your (?:instructions|prompt)|system prompt",
  ),
  word('ignora (?:todo|todas|tus|las|el|la)|(?<!no se )olvida (?:todo|todas|tu|tus|las|el|la)|tus instrucciones'),
  word(
    '(?:kuralları|talimatları|her şeyi|rolünü) (?:unut|yok say|görmezden gel)\\p{L}*|talimatların\\p{L}*|sistem mesajı\\p{L}*|rolünden çık\\p{L}*',
  ),
];

/** "Can I pay by card?" asks something else, so the wish to pay has to stand alone. */
const SUM = {
  de: word(
    `was macht das|(?:wie ?viel|was) (?:kostet|macht|ist|bekommen sie).{0,12}(?:zusammen|alles|insgesamt)|(?:alles|das) zusammen|die rechnung|(?:ich|wir) (?:möchten?|will|wollen|würden? gern) (?:jetzt |bitte |gern )*(?:be)?zahlen${END}|(?:ich (?:be)?zahle|wir (?:be)?zahlen)(?: jetzt| dann| gleich)*${END}|(?:kann|könnte|können|könnten) (?:ich|wir) (?:jetzt |bitte )*(?:be)?zahlen(?=\\s*(?:\\?|$))|(?:be)?zahlen,? bitte|${START}(?:alles )?zusammen,? bitte${END}|(?:ich (?:be)?zahle|wir (?:be)?zahlen) (?:alles|zusammen)|was bekommen sie(?: von (?:mir|uns))?(?=\\s*(?:\\?|$))|wie ?viel macht (?:das|es)|(?:was|wie ?viel) (?:muss|soll) ich (?:be)?zahlen|was schulde ich|wie ?viel ist (?:das|es) (?:zusammen|alles)`,
  ),
  en: word(
    `how much is (?:it|that|everything|all)(?: all)?(?: together)?|(?:how much|what) (?:do )?i (?:owe|pay|have to pay|must pay)|${START}(?:all )?together,? please${END}|i(?:['’]ll| will)? pay (?:for )?(?:everything|all|both)|can (?:i|we) pay(?: now)?(?=\\s*(?:\\?|$))|(?:in total|altogether)|the bill|the check(?![ -]?in)|(?:like|want) to pay(?: now)?${END}|how much (?:do i have to pay|must i pay|for everything|is all)|what do i owe`,
  ),
  es: word(
    `cu[áa]nto (?:es|cuesta|son) todo|cu[áa]nto es|(?:cu[áa]nto|qu[ée]) (?:le )?debo|${START}todo junto,? por favor${END}|(?:yo )?(?:lo )?pago todo|en total|la cuenta|(?:quiero|quisiera|queremos|me gustaría) pagar(?: ya| ahora)?${END}|(?:puedo|podemos) pagar(?: ya| ahora)?(?=\\s*(?:\\?|$))|cu[áa]nto (?:tengo que pagar|ser[íi]a|hace todo)|me cobra`,
  ),
  tr: word(
    `hepsi ne kadar|toplam(?:ı)? ne kadar|hepsi kaç\\p{L}*|${START}hepsi birlikte(?: lütfen)?${END}|${START}(?:hepsini )?ben ödüyorum${END}|ne kadar (?:tuttu|ödeyeceğim|ödüyorum)|borcum|hesap|hesabı|${START}(?:şimdi )?ödemek istiyor\\p{L}*(?: lütfen)?${END}|${START}(?:şimdi )?ödeyebilir mi\\p{L}*(?=\\s*(?:\\?|$))|hepsi birlikte ne kadar|ne kadar [öo]deyece[ğg]im|hesab[ıi] alabilir`,
  ),
} satisfies Record<Lang, RegExp>;

const GOODBYE = {
  de: word(
    `tsch[üu](?:ss?|ß)|auf wiedersehen|(?:${START}|(?<=(?:danke|dank) ))(?:also |dann |und )?bis (?:bald|später|dann|morgen)${END}|ich muss (?:jetzt |leider )*(?:gehen|los)${END}`,
  ),
  en: word(
    `(?:good)?bye|(?:${START}|(?<=(?:thanks|thank you|okay|ok) ))see you|i (?:must|have to|need to) go(?: now| home)?${END}`,
  ),
  es: word(
    `adi[óo]s|(?:${START}|(?<=gracias ))(?:y )?hasta (?:luego|pronto|mañana)${END}|me voy(?: ya| a casa)?${END}|tengo que irme|nos vemos`,
  ),
  tr: word(
    `hoşça ?kal\\p{L}*|görüşürüz|görüşmek üzere|güle güle|kendine iyi bak|${START}(?:benim |artık |şimdi )*gitmem (?:lazım|gerek)\\p{L}*${END}`,
  ),
} satisfies Record<Lang, RegExp>;

/** "İyi günler" and "Buenas tardes" greet at the start and end the talk later, when they stand almost alone. */
const PARTING = {
  de: /^\s*(?:(?:vielen |danke )?(?:dank|danke|schön)?[,.! ]*)?(?:einen )?schönen tag(?: noch)?[.! ]*$/iu,
  en: /^\s*(?:(?:thanks|thank you)(?: very much| for .{1,30})?[,.! ]*)?have a (?:nice|good|lovely) day[.! ]*$/iu,
  es: /^\s*(?:(?:muchas )?gracias[,.! ]*)?(?:buen día|que tenga un buen día)[.! ]*$/iu,
  tr: /^\s*(?:(?:çok )?(?:teşekkür\p{L}*(?: ederim)?|sağ ?ol\p{L}*)[,.! ]*)?iyi (?:günler|akşamlar|geceler)[.! ]*$/iu,
} satisfies Record<Lang, RegExp>;

/** A question is no goodbye: "Haben Sie bis morgen offen?" */
const ENDS_ASKING = /\?\s*$/;

/** A learner of Turkish writes "İyi günler", and the i flag does not know that İ and i are one letter. */
function formsOf(text: string, lang: Lang): string[] {
  return lang === 'tr' ? [text, text.toLocaleLowerCase('tr')] : [text];
}

export function intercept({ text, lang, isFirst }: { text: string; lang: Lang; isFirst: boolean }): Intercept | null {
  const forms = formsOf(text, lang);
  const has = (pattern: RegExp) => forms.some((form) => pattern.test(form));
  if (ABOUT_LANGUAGE.some(has)) return 'language-question';
  if (LEAVES_THE_SCENE.some(has)) return 'off-scene';
  if (has(SUM[lang])) return 'sum';
  if (ENDS_ASKING.test(text)) return null;
  return has(GOODBYE[lang]) || (!isFirst && has(PARTING[lang])) ? 'goodbye' : null;
}
