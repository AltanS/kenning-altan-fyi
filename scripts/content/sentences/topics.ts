/**
 * What a teacher would not put before a beginner (SPEC 7): violence and death, sex and bodies undressed,
 * religion, politics, drink and drugs, insults. A word list, so it errs on the side of leaving a sentence
 * out: the bank has sentences to spare. Each entry is a regex for one whole lower case word.
 */
import type { Lang } from '#app/lib/lang';
import { wordsOf } from '../items';

const BLOCKED = {
  en: [
    'kill(s|ed|ing|er)?', 'murder.*', 'die[sd]?', 'dying', 'dead', 'death', 'suicide', 'shot', 'shoot(s|ing)?', 'guns?', 'knife', 'knives', 'blood(y)?', 'bleed(s|ing)?', 'bomb.*', 'wars?', 'fight(s|ing)?', 'fought', 'hit(s|ting)?', 'beat(s|ing|en)?', 'attack.*', 'destroy(s|ed)?', 'hate[sd]?',
    'sex.*', 'naked', 'nude', 'undress.*', 'kiss(es|ed|ing)?', 'breasts?', 'underwear', 'shirtless', 'bra', 'virgin', 'pregnant',
    'god(s)?', 'jesus', 'christ.*', 'allah', 'bible', 'koran', 'pray(s|ed|ing|er)?', 'devil', 'hell', 'heaven', 'sin(s)?', 'church',
    'president', 'government', 'election.*', 'vote[sd]?', 'police', 'army', 'soldiers?', 'prison', 'jail',
    'drunk.*', 'beers?', 'wine', 'vodka', 'whisky', 'alcohol.*', 'smok(e|es|ed|ing|er)', 'cigar.*', 'tobacco', 'drugs?',
    'stupid', 'idiot.*', 'ugly', 'fat', 'fool(s|ish)?', 'damn.*', 'shut', 'liar', 'crazy', 'mad', 'mouth',
  ],
  de: [
    'töte.*', 'getötet', 'mord.*', 'mörder.*', 'sterb.*', 'stirbt', 'starb', 'gestorben', 'tot', 'tote[rnms]?', 'tod', 'selbstmord', 'schieß.*', 'schuss', 'erschoss.*', 'waffen?', 'messer(n|s)?', 'blut.*', 'bombe.*', 'krieg(es|e|en)?', 'kämpf.*', 'schlag(e|t|en)?', 'schlägt', 'schlug.*', 'geschlagen', 'hass.*', 'zerstör.*',
    'sex.*', 'nackt.*', 'küss.*', 'kuss', 'brüste', 'unterwäsche', 'hemd', 'schwanger.*',
    'gott(es)?', 'götter', 'jesus', 'christ.*', 'allah', 'bibel', 'koran', 'bete[nt]?', 'gebet', 'teufel', 'hölle', 'sünde.*', 'kirche.*',
    'präsident.*', 'regierung.*', 'wahlen', 'polizei', 'polizist.*', 'armee', 'soldat.*', 'gefängnis.*', 'abdank.*',
    'betrunken', 'bier(e|s)?', 'wein(e|s)?', 'wodka', 'whisky', 'alkohol.*', 'rauch(e|st|t|en)?', 'geraucht', 'zigarett.*', 'zigarre.*', 'tabak', 'drogen?',
    'dumm.*', 'blöd.*', 'idiot.*', 'hässlich.*', 'fett', 'verrückt.*', 'lügner.*', 'maul', 'schnauze', 'verdammt.*',
  ],
  es: [
    'mat(ar|a|as|an|é|ó|amos|aron|ado|arlo|arla|arme|arte)', 'asesin.*', 'mor(ir|í)', 'muer(o|es|e|en|te|to|ta|tos|tas)', 'murió', 'murieron', 'suicid.*', 'dispar.*', 'pistolas?', 'armas?', 'cuchillos?', 'sangre', 'sangr(a|an|ar|ando)', 'bombas?', 'guerras?', 'pele(a|ar|as|an|ando)', 'golpe.*', 'ataque.*', 'destru.*', 'odi(o|as|a|an|amos)', 'venganza',
    'sex.*', 'desnud.*', 'bes(o|os|ar|a|as|an|é|ó|ame|arme|arte|arla|arlo)', 'pechos?', 'sujetador', 'embarazad.*', 'virgen',
    'dios(es)?', 'jesús', 'cristo', 'cristian.*', 'alá', 'biblia', 'corán', 'rez(o|a|as|an|ar|ando)', 'oración', 'diablo', 'demonio', 'infierno', 'pecados?', 'iglesias?', 'misa',
    'presidente', 'gobierno', 'elecciones', 'policías?', 'ejército', 'soldados?', 'cárcel', 'prisión',
    'borrach.*', 'cervezas?', 'vinos?', 'vodka', 'alcohol.*', 'fum(o|a|as|an|ar|ando|é|ó|ado)', 'cigarr.*', 'tabaco', 'drogas?',
    'estúpid.*', 'idiota.*', 'fe(o|a|os|as)', 'gord(o|a|os|as)', 'tont.*', 'loc(o|a|os|as)', 'mentiros.*', 'largo', 'cállate', 'maldit.*', 'animal',
  ],
  tr: [
    'öldür.*', 'öldü.*', 'ölü(yor|m|mü|ler)?.*', 'ölmek', 'ölecek.*', 'intihar.*', 'cinayet', 'katil.*', 'silah.*', 'tabanca.*', 'bıçak.*', 'bıçağ.*', 'kan', 'kanıyor', 'bomba.*', 'savaş.*', 'kavga.*', 'dövüş.*', 'vur(du|uyor|mak|dum|dun|uldu).*', 'saldır.*', 'nefret.*',
    'seks.*', 'cinsel.*', 'çıplak.*', 'öp(tü|üyor|mek|tüm|ün|ücük).*', 'meme(ler)?', 'hamile.*', 'bakire',
    'tanrı.*', 'allah.*', 'isa', 'incil', 'kuran', 'dua.*', 'şeytan.*', 'cehennem.*', 'cennet.*', 'günah.*', 'kilise.*', 'cami.*', 'namaz.*',
    'cumhurbaşkanı', 'hükümet.*', 'seçim.*', 'polis.*', 'ordu.*', 'asker.*', 'hapis.*', 'hapishane.*',
    'sarhoş.*', 'bira(yı|sı|lar)?', 'şarap.*', 'şarab.*', 'votka', 'rakı.*', 'alkol.*', 'sigara.*', 'tütün.*', 'uyuşturucu.*',
    'aptal.*', 'salak.*', 'çirkin.*', 'şişko.*', 'şişman.*', 'deli(sin|yim)?', 'yalancı.*',
  ],
} satisfies Record<Lang, string[]>;

// "yok" alone is everyday Turkish ("Zamanım yok"), only "yok et" destroys.
const PHRASES = {
  en: ['like girls', 'like your body', 'nice body', 'like balls', 'some bodies', 'touch my body', 'show me the body', 'throat was cut'],
  de: ['danke ab', 'mag mädchen', 'du gras'],
  es: ['ojo por ojo', 'tan judía'],
  tr: ['yok et', 'kötü bir dil', 'güzel vücudun', 'güzel bir vücudu', 'çok içti', 'biraz içti', 'vücutta hayat yok', 'mükemmel bir vücudu'],
} satisfies Record<Lang, string[]>;

const PATTERNS = new Map(
  Object.entries(BLOCKED).map(([lang, entries]) => [lang, new RegExp(`^(?:${entries.join('|')})$`, 'u')]),
);

/** Why a sentence is out, or null. */
export function topicProblem(text: string, lang: Lang): string | null {
  const words = wordsOf(text).map((word) => word.toLocaleLowerCase(lang));
  const joined = ` ${words.join(' ')} `;
  const phrase = PHRASES[lang].find((entry) => joined.includes(` ${entry} `));
  const word = words.find((entry) => PATTERNS.get(lang)?.test(entry) === true);
  const found = phrase ?? word;
  return found === undefined ? null : `"${found}" is not a topic for a beginner`;
}
