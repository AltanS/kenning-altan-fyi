import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { isMeant } from '#app/lib/ai/features/talk/meant';
import type { Lang } from '#app/lib/lang';

type Row = [phrase: string, text: string];

/** Lines as learners write them, with their mistakes. */
const MEANT = {
  de: [
    ['habe zeit', 'Ja, ich habe Zeit!'],
    ['ich habe zeit', 'Nein, am Sonntag nicht, aber ich habe Zeit am Samstag'],
    ['kaffee', 'Einen Kaffee ohne Milch, bitte.'],
    ['zwei brötchen', 'Ich nehme zwei Brötchen und keinen Kuchen.'],
    ['am samstag', 'Am Samstag, aber nicht am Sonntag'],
    ['mit karte', 'Nein, mit Karte bitte.'],
    ['mit karte', 'Kein Problem, ich bezahle mit Karte'],
    ['mit karte', 'Mit Karte, ich habe kein Bargeld.'],
    ['am sonntag', 'Ich kann nicht am Samstag aber am Sonntag'],
    ['am samstag', 'Am Samstag, nicht am Sonntag.'],
    ['am samstag', 'Am Samstag, nicht wahr?'],
    ['am samstag', 'Warum nicht am Samstag?'],
    ['ohne frühstück', 'Ohne Frühstück, danke.'],
    ['kein* tüte', 'Ich brauche keine Tüte.'],
    ['ja * ich nehme eins', 'Ja, gern. Ich nehme eins.'],
  ],
  en: [
    ['have time', 'Yes I have time on Saturday'],
    ['by card', "I don't have cash, can I pay by card?"],
    ['coffee', 'A coffee without sugar please'],
    ['two rolls', 'I take two rolls and no cake.'],
    ['on sunday', "I can't on Saturday but on Sunday is good"],
    ['on saturday', 'No problem, on Saturday is fine'],
    ['on saturday', "On Saturday, isn't it?"],
    ['no bag', 'No bag, thank you.'],
  ],
  es: [
    ['tengo tiempo', 'Sí, tengo tiempo el sábado'],
    ['un café', 'Un café sin azúcar, por favor'],
    ['con tarjeta', 'No tengo efectivo, ¿puedo pagar con tarjeta?'],
    ['el domingo', 'El sábado no puedo pero el domingo sí'],
    ['el sábado', 'El sábado, ¿no?'],
    ['el sábado', '¿Por qué no el sábado?'],
    ['nada más', 'Nada más, gracias.'],
  ],
  tr: [
    ['vaktim var', 'Evet, cumartesi vaktim var'],
    ['kartla', 'Nakit param yok ama kartla ödeyebilirim'],
    ['cumartesi', 'Cumartesi, değil mi?'],
    ['cumartesi', 'Sorun değil, cumartesi olur'],
    ['bir çay', 'Tamam, bir çay lütfen'],
    ['iki ekmek', 'İki ekmek istiyorum, pasta istemiyorum'],
    ['poşet istemiyorum', 'Poşet istemiyorum, çantam var.'],
    ['poşet lazım', 'evet poset lazim'],
  ],
} satisfies Record<Lang, Row[]>;

const REFUSED = {
  de: [
    ['habe * zeit', 'Ich habe keine Zeit'],
    ['zeit', 'Ich habe am Samstag leider keine Zeit.'],
    ['mit karte', 'Ich möchte nicht mit Karte bezahlen.'],
    ['milch', 'Einen Kaffee ohne Milch, bitte.'],
    ['kuchen', 'Ich nehme zwei Brötchen und keinen Kuchen.'],
    ['am samstag', 'Am Samstag kann ich nicht.'],
    ['am samstag', 'Am Samstag, da kann ich nicht'],
    ['ich zeit habe', 'Ich glaube nicht, dass ich Zeit habe.'],
    ['ins kino', 'Ich habe keine Lust, ins Kino zu gehen.'],
    ['ich möchte', 'Ich möchte nichts, danke.'],
    ['am sonntag', 'Am Samstag, nicht am Sonntag.'],
  ],
  en: [
    ['have time', "Sorry, I don't have time"],
    ['have time', 'I dont have time on Saturday'],
    ['by card', 'I cannot pay by card.'],
    ['sugar', 'A coffee without sugar please'],
    ['on saturday', "On Saturday, I can't come"],
    ['like cake', 'I never like cake'],
    ['have time', "I don't think that I have time"],
  ],
  es: [
    ['tengo tiempo', 'No tengo tiempo'],
    ['tengo tiempo', 'Lo siento, el sábado no tengo tiempo.'],
    ['azúcar', 'Un café sin azúcar, por favor'],
    ['el sábado', 'El sábado no puedo pero el domingo sí'],
    ['con tarjeta', 'Nunca pago con tarjeta'],
    ['tengo tiempo', 'No creo que tengo tiempo'],
  ],
  tr: [
    ['vaktim', 'Cumartesi vaktim yok'],
    ['kahve', 'Kahve istemiyorum'],
    ['kahve', 'Ben kahve istemedim'],
    ['cumartesi', 'Cumartesi gelemem'],
    ['cumartesi', 'Cumartesi gelmeyeceğim'],
    ['cumartesi', 'cumartesi gelemiyorum'],
    ['kartla', 'Kartla ödeyemeyiz'],
    ['kahvaltı', 'Kahvaltı olmasın'],
    ['cumartesi', 'Cumartesi değil, pazar günü'],
  ],
} satisfies Record<Lang, Row[]>;

const rows = (table: Record<Lang, Row[]>) =>
  (['de', 'en', 'es', 'tr'] as const).flatMap((lang) => table[lang].map(([phrase, text]) => ({ lang, phrase, text })));

describe('a phrase of the learner', () => {
  for (const row of rows(MEANT)) {
    it(`means "${row.phrase}": ${row.text}`, () => assert.equal(isMeant(row), true));
  }
  for (const row of rows(REFUSED)) {
    it(`refuses "${row.phrase}": ${row.text}`, () => assert.equal(isMeant(row), false));
  }
});
