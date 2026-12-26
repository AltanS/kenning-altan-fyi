/**
 * Bank rows that no rule catches and that would show a learner something wrong, by Tatoeba sentence id (one
 * number space for all languages). The build leaves them out.
 */
const PAYMENT_CARD = '"Here\'s my card" hands over a visiting card or an identity card, not the payment card it would be listed under';

export const EXCLUDED_SENTENCES: ReadonlyMap<string, string> = new Map([
  ['5783637', '"Bu çok hoş." is linked to "This is pretty much it.", which is not what it says'],
  ['56192', PAYMENT_CARD],
  ['1552214', PAYMENT_CARD],
  ['1279968', PAYMENT_CARD],
  ['1252165', PAYMENT_CARD],
  ['1152587', '"¿Podría ver su ticket?" asks for an entrance or travel ticket, not the receipt it would be listed under'],
  ['1240552', '"un ticket de descuento" is a discount voucher, not the receipt it would be listed under'],
  ['1229632', '"ticket para el concierto" is an entrance ticket, not the receipt it would be listed under'],
]);
