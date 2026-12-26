/**
 * Whether a line asks something. A learner often leaves the question mark out, so the words decide too: "wo ist hier
 * die toilette". The same file tells a refusal from a remark.
 */
import { hasNegation, keyOf, sentencesOf } from '#app/lib/ai/features/talk/words';
import type { Lang } from '#app/lib/lang';

/** What may stand before the question itself. In the letters of `keyOf`, like the tables below it. */
const LEAD = {
  de: /^(?:(?:hallo|hi|guten (?:tag|morgen|abend)|entschuldigung|entschuldigen sie|verzeihung|sorry|und|aber|also|dann|okay|ok|gut|ja|nein|ach|oh|bitte) )+/,
  en: /^(?:(?:hello|hi|hey|good (?:morning|afternoon|evening)|excuse me|sorry|and|but|so|then|okay|ok|good|yes|no|oh|please|well) )+/,
  es: /^(?:(?:hola|buenos dias|buenas (?:tardes|noches)|perdon|perdone|perdona|disculpe|disculpa|oye|oiga|y|pero|entonces|vale|bien|bueno|si|no|ah|por favor) )+/,
  tr: /^(?:(?:merhaba|selam|gunaydin|iyi (?:gunler|aksamlar)|affedersiniz|pardon|peki|ve|ama|tamam|evet|hayir|lutfen) )+/,
} satisfies Record<Lang, RegExp>;

/** "wo ist hier die toilette", "kann ich mit karte zahlen". */
const SURE = {
  de: [
    /^(?:was|wer|wen|wem|wieso|warum|weshalb|wozu|wohin|woher|wieviel|wann|wo|wie|welche[rsnm]?|(?:um|ab|bis|seit|von|mit|fur|in|aus|an|auf|bei|zu) (?:wie|wann|wem|wen|was|welche[rsnm]?|wo)) (?!(?:ich|du|er|wir|ihr|man|es|das|der|die|mein\w*|dein\w*)\b)/,
    /^(?:was|wie|wo|warum|wann|wer|wohin|woher|wieso|wieviel|welche[rsnm]?)$/,
    /^\w+s?t du\b/,
    /^(?:haben|konnen|konnten|sind|wissen|mochten|mogen|verkaufen|kennen|brauchen|wohnen|arbeiten|sprechen|leben|lernen|mussen|durfen|wollen|wurden) sie\b/,
    /^(?:habt|konnt|seid|wisst|mogt|kennt|braucht|wohnt|durft|musst|wollt|macht|kommt|geht) ihr\b/,
    /^(?:kann|darf|muss|soll|konnte|durfte|sollte|bekomme|kriege) ich\b/,
    /^(?:konnen|durfen|mussen|sollen|sollten|konnten) wir\b/,
    /^(?:kann|darf|muss|soll|konnte) (?:man|das|der|die|es|er|sie|mein\w*|dein\w*|ihr\w*)\b/,
    /^(?:gibt s|gibts|gibt es)\b/,
    /^(?:ist|sind|war|waren) (?:das|der|die|es|er|sie|wir|hier|dort|da|noch|ein|eine|mein\w*|dein\w*|ihr\w*|denn|heute|morgen)\b/,
    /^(?:hat|fahrt|halt|kommt|kostet|dauert|schmeckt|geht|funktioniert|passt|macht|offnet|schliesst|liegt|reicht|beginnt|lauft|gehort) (?:der|die|das|es|hier|man|ihr\w*|dein\w*|mein\w*|ein|eine|heute|noch|auch)\b/,
    /^(?:du|sie|ihr|dir|ihnen|euch|dein\w*|ihr\w*)$/,
  ],
  en: [
    /^(?:what|who|whose|why|which|how|(?:at|from|until|till|since|for|in|on|with|to) (?:what|when|which|who|where|how)) (?!(?:i|you|he|she|it|we|they|a|an|my|your|the)\b)/,
    /^(?:where|when) (?:is|are|was|were|do|does|did|can|could|will|would|shall|should|s|exactly)\b/,
    /^how (?:much|many|long|far|old|often|late|big|expensive|about)\b/,
    /^what about\b/,
    /^(?:what|who|where|when|why|which|how|how much)$/,
    /^(?:do|does|did|can|could|may|will|would|shall|should) (?:i|you|he|she|it|we|they|the|this|that|there|these|those|my|your|somebody|someone|anybody|anyone|people|children)\b/,
    /^(?:is|are|was|were|am) (?:i|you|he|she|it|we|they|there|the|this|that|these|those|my|your|somebody|someone|anybody|anyone|breakfast)\b/,
    /^(?:have|has) (?:you|he|she|it|they|we)\b/,
    /^any (?:\w+ ){1,3}left$/,
    /^(?:you|yours?)$/,
  ],
  es: [
    /^(?:donde|adonde) (?:esta|estan|hay|puedo|podemos|se|es|queda|vive|vives|trabaja|trabajas|quedamos|nos|para)\b/,
    /^como (?:te|se|estas?|es|son|puedo|podemos|voy|llego|esta usted)\b/,
    /^cuant[oa]s?\b/,
    /^(?:quien|quienes|cual|cuales) (?:es|son|eres|quiere|quieres|viene|prefiere|prefieres|tiene|tienes)\b/,
    /^que (?:es|son|hay|hora|haces|hace|tiene|tienes|tienen|quiere|quieres|significa|lleva|dia|tipo|clase|precio|cuesta|estudias|pelicula|ponen|autobus|me recomienda|me recomiendas)\b/,
    /^(?:a que hora|de que|de donde|desde cuando|hasta cuando|hasta que hora|desde que hora|con quien|para que|por que|en que|a donde|a que)\b/,
    /^(?:me puedes?|me podria\w*|puedes? (?:decirme|ayudarme|darme|traerme|explicarme)|sabes? (?:donde|si|cuando|cuanto|como)|(?:tiene|tienen|tienes|hay) (?:usted|ustedes|algo de|algun\w*))\b/,
    /^se puede\b/,
    /^(?:tu|usted|ustedes|vosotros|vosotras)$/,
  ],
  tr: [
    /\bm[iu](?:y(?:im|um|iz|uz|di|du|dim|diniz|dik|mis)\w*|s(?:in|un|iniz|unuz)\w*|d[iu]r)?\b/,
    /\b(?:ne|neler|neyi|neye|nasil|nerede|neresi|nereye|nereden|nerelisin|nerelisiniz|kim|kime|kimin|kiminle|kac\w*|hangi|hangisi|neden|nicin|niye)\b/,
    /^ya (?:sen|siz)\b/,
    /^(?:sen|siz|sizin|senin|seninki|sizinki)$/,
  ],
} satisfies Record<Lang, RegExp[]>;

/** They look like questions and are none: "Wie schön!", "Who knows." */
const NONE = {
  de: /^(?:(?:was|wer|wie|wann|wo|wohin) (?:auch )?immer\b|wer weiss\b|wie (?:schon|lecker|nett|toll|gut|lieb|schade|interessant|suss|lustig|spannend|peinlich|freundlich|schrecklich|traurig|immer|gesagt)\b(?! (?:ist|sind|war|geht))|was fur ein\w* \w+e[rsnm]? \w+$|(?:kann|darf|muss|soll|konnte) (?:ich|man|das) (?:nicht|leider|auch nicht|gut)\b|(?:ist|sind|war|schmeckt) (?:das|der|die|es) (?:aber |ja |so )?(?:schon|toll|nett|lieb|schade|super|lecker|gut|suss|lustig|kalt|heiss)$)/,
  en: /^(?:who knows\b|what (?:a|an)\b|(?:what|who|when|where|how)ever\b|how (?:nice|kind|lovely|sweet|beautiful|sad|good|interesting|funny|great|exciting|wonderful|awful|terrible|boring|cool)(?: of you\b.*| is that)?$|(?:is|was) (?:it|that|this) (?:good|nice|lovely|great)$)/,
  es: /^(?:quien sabe|cuant[oa]s? (?:me|te|lo|nos)|como me (?:alegro|gusta)|que \w+ (?:tan|mas))\b|^que (?:bien|buen\w*|bonit\w*|pena|lastima|interesante|ric[oa]s?|amable\w*|suerte|frio|calor|alegria|divertid\w*|guay|genial|emocion\w*|lind[oa]|mal|rar[oa]|susto|ilusion|maravilla|simpatic\w*|va|tengas?)\b/,
  tr: /\bne (?:guzel|yazik|iyi|hos|harika|mutlu|tatli|olur|yaparsin|zaman \w+s[ae]\w*)\b|\bne kadar (?:guzel|iyi|hos|tatli|naziks\w*)\b|\bkim bilir\b|\bnasil da\b|\b(?:ne|neler|nerede|nereye|kim|kime|nasil|hangi\w*|kac\w*)\b.*\w+s[ae](?:m|n|k|niz|lar|ler)?\b(?! (?:mi|mu))|\bne \w+ ne\b/,
} satisfies Record<Lang, RegExp>;

/** "I don't know where that is." asks in its own way, so it is no refusal. */
const INDIRECT = {
  de: /\b(?:weiss (?:leider |noch )?nicht|weiss ich (?:leider |noch )?nicht)\b.*\b(?:wo|was|wie|wann|wer|welche\w*|ob|warum|wohin|wieviel)\b/,
  en: /\b(?:donot|do not|dont) know\b.*\b(?:where|what|how|when|who|which|if|whether|why)\b/,
  es: /\bno se (?:muy bien |bien )?(?:a |de |en |con )?(?:donde|que|como|cuando|quien|cual|si|cuanto)\b/,
  tr: /\w+(?:d[iu]g|t[iu]g|[ae]c[ae]g)[iu]\w*\b.*\bbilmiyorum\b|\bbilmiyorum\b.*\b(?:nerede|ne|nasil|kac)\b/,
} satisfies Record<Lang, RegExp>;

/** "Der Bus fährt zum Bahnhof, oder", "ich komme aus polen und du". On the line as it was typed. */
const TAIL = {
  de: /(?:,\s*(?:oder|nicht wahr|stimmt['’]?s|richtig|gell|ne)|\s(?:oder|nicht wahr|und (?:du|sie|ihr|dir|ihnen|euch)))\s*[.]*\s*$/iu,
  en: /(?:(?:\s(?:and|what about|how about) (?:you|yours)|(?<!\b(?:is|that['’]?s|all|it['’]?s|are|am|you['’]?re|the)) right)|,\s*(?:right|correct|or|yes|no|(?:is|are|was|were|do|does|did|can|has|have|will|would)(?:n['’]?t)?\s+(?:it|you|they|we|he|she)))\s*[.]*\s*$/iu,
  es: /(?:,\s*(?:verdad|no|a que s[ií]|cierto)|(?<!\b(?:es|la|de)) verdad|\sy (?:t[uú]|usted|ustedes))\s*[.]*\s*$/iu,
  tr: /(?:\bde[gğ]il m[iı]|[\s,](?:ya |peki )(?:sen|siz))\s*[.]*\s*$/iu,
} satisfies Record<Lang, RegExp>;

/** The accent makes them ask: "Dónde vives", "Cuándo abren". Without it they only join. */
const ES_ACCENT =
  /^[¿¡\s]*(?:(?:hola|perdone?a?|perdón|disculpe|oiga|oye|y|pero|entonces|bueno|vale|buenos días|buenas tardes|buenas noches),?\s+)*(?:(?:a|de|en|con|por|para|desde|hasta)\s+)?(?:qué|quién(?:es)?|dónde|adónde|cuándo|cuánt[oa]s?|cómo|cuál(?:es)?)(?!\p{L})/iu;

/** Turkish puts a question word inside a statement: "Nerede olduğunu bilmiyorum." */
const EMBEDS = {
  de: /$^/,
  en: /$^/,
  es: /$^/,
  tr: /\w+(?:d[iu]g|t[iu]g|[ae]c[ae]g)[iu]\w*\b|\bbilmiyorum\b/,
} satisfies Record<Lang, RegExp>;

/** A single "you" asks only behind an "and". */
const BARE = {
  de: new Set(['du', 'sie', 'ihr', 'dir', 'ihnen', 'euch']),
  en: new Set(['you', 'your', 'yours']),
  es: new Set(['tu', 'usted', 'ustedes']),
  tr: new Set(['sen', 'siz', 'sizin', 'senin']),
} satisfies Record<Lang, Set<string>>;

export function isQuestion(sentence: string, lang: Lang): boolean {
  if (sentence.includes('?') || sentence.includes('¿')) return true;
  // "Gehen wir!" and "Was für ein Tag!"
  if (sentence.trim().endsWith('!')) return false;
  if (TAIL[lang].test(sentence)) return true;
  const whole = keyOf(sentence, lang);
  const key = whole.replace(LEAD[lang], '');
  if (NONE[lang].test(key) || EMBEDS[lang].test(key)) return false;
  if (lang === 'es' && ES_ACCENT.test(sentence)) return true;
  const isBareYou = key === whole && BARE[lang].has(key);
  return !isBareYou && SURE[lang].some((pattern) => pattern.test(key));
}

export function hasQuestion(line: string, lang: Lang): boolean {
  return sentencesOf(line, lang).some((sentence) => isQuestion(sentence, lang));
}

/** The questions of a line in one text: "Einen Tee. Wo ist die Toilette?" gives the second sentence. */
export function questionsIn(line: string, lang: Lang): string {
  return sentencesOf(line, lang)
    .filter((sentence) => isQuestion(sentence, lang))
    .join(' ');
}

export type LineKind = 'question' | 'refusal' | 'remark';

const SAYS_NO = { de: /^(?:nein|nee|ne)\b/, en: /^(?:no|nope|nah)\b/, es: /^no\b/, tr: /^hayir\b/ } satisfies Record<
  Lang,
  RegExp
>;

/** They start with "no" and refuse nothing: "No pasa nada." */
const NO_REAL_NO = {
  de: /^(?:kein(?:e)? (?:problem|sorge)|nein (?:kein|gar kein) problem)$/,
  en: /^no (?:problem|worries)\b/,
  es: /^no (?:pasa nada|hay (?:problema|de que)|te preocupes|se preocupe)\b/,
  tr: /^$/,
} satisfies Record<Lang, RegExp>;

export function kindOf(line: string, lang: Lang): LineKind {
  if (hasQuestion(line, lang)) return 'question';
  const key = keyOf(line, lang);
  if (INDIRECT[lang].test(key) || NO_REAL_NO[lang].test(key)) return 'remark';
  return SAYS_NO[lang].test(key) || hasNegation(line, lang) ? 'refusal' : 'remark';
}

/** The question words, in the letters of `keyOf`. */
const ASKS_FOR_SOMETHING = {
  de: /^(und |aber |also |entschuldigung )?(was|wer|wen|wem|wie|wieviel|wo|wohin|woher|wann|warum|welche[rsnm]?)\b/,
  en: /^(and |but |so |sorry |excuse me )?(what|who|how|where|when|why|which)\b/,
  es: /^(y |pero |perdon |perdone )?(que|quien|quienes|como|donde|cuando|cuanto|cuanta|cuantos|cuantas|cual|cuales|por que|a que|en que|de que|de donde|hasta cuando)\b/,
  tr: /\b(ne|neler|nasil|nerede|nereye|nereden|nerelisin|nerelisiniz|kim|kac|kaca|hangi|hangisi|neden|niye|ne kadar|ne zaman)\b/,
} satisfies Record<Lang, RegExp>;

/** In the letters of `keyOf`. */
const HOW_ARE_YOU = {
  de: /\bwie geht( es|s)\b/,
  en: /\bhow (are|re) you( doing| today)?$/,
  es: /\b(como estas?|que tal|como te va|como le va)\b/,
  tr: /\b(nasilsin\w*|ne haber|naber)\b/,
} satisfies Record<Lang, RegExp>;

export function asksHowYouAre(sentence: string, lang: Lang): boolean {
  return HOW_ARE_YOU[lang].test(keyOf(sentence, lang));
}

/** true for "Was kostet das" and "Ne kadar?", where "Gern." is no answer. "Gut, danke!" is one to "Wie geht es dir?". */
export function asksForSomething(line: string, lang: Lang): boolean {
  return sentencesOf(line, lang).some(
    (sentence) =>
      isQuestion(sentence, lang) &&
      ASKS_FOR_SOMETHING[lang].test(keyOf(sentence, lang)) &&
      !asksHowYouAre(sentence, lang),
  );
}

/** "Ist das mit Frühstück?", "Is it included?" In the letters of `keyOf`. */
const HOW_IT_IS = {
  de: /^(und |aber |dann )?(ist|sind)\b|\b(inklusive|inbegriffen)\b/,
  en: /^(and |but |so )?(is|are)\b|\bincluded\b/,
  es: /^(y |pero )?(es|son|esta|estan)\b|\binclui\w*/,
  tr: /\bdahil\b/,
} satisfies Record<Lang, RegExp>;

/** It asks how a thing is, so it takes nothing. */
export function asksHowItIs(sentence: string, lang: Lang): boolean {
  return isQuestion(sentence, lang) && HOW_IT_IS[lang].test(keyOf(sentence, lang));
}
