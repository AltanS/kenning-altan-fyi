/** What the Turkish rules in ../turkish.ts cannot know. Written by hand. The key is the lemma or the last word of a phrase. */

export interface TurkishNounRule {
  /** The stem before a vowel ending: burn- (burnu), kâğıd- (kâğıdı), suy- (suyu). */
  stem?: string;
  /** Front vowels in the endings after a back vowel: saat, saati. */
  isFront?: true;
  /** Two vowels or more, and the last letter stays hard: hukuk, hukuku. */
  isHard?: true;
  /** Compounds that end in "its": otobüs durağı has the base otobüs durak. An empty rule says that a phrase is none. */
  base?: string;
}

export const TR_NOUNS = new Map(
  Object.entries<TurkishNounRule>({
    // A vowel drops out before a vowel ending.
    ağız: { stem: 'ağz' },
    akıl: { stem: 'akl' },
    alın: { stem: 'aln' },
    beyin: { stem: 'beyn' },
    boyun: { stem: 'boyn' },
    burun: { stem: 'burn' },
    fikir: { stem: 'fikr' },
    göğüs: { stem: 'göğs' },
    isim: { stem: 'ism' },
    izin: { stem: 'izn' },
    karın: { stem: 'karn' },
    metin: { stem: 'metn' },
    nehir: { stem: 'nehr' },
    oğul: { stem: 'oğl' },
    omuz: { stem: 'omz' },
    resim: { stem: 'resm' },
    sabır: { stem: 'sabr' },
    şehir: { stem: 'şehr' },
    şekil: { stem: 'şekl' },
    // t becomes d, or a word of one syllable goes soft.
    armut: { stem: 'armud' },
    borç: { stem: 'borc' },
    cep: { stem: 'ceb' },
    cilt: { stem: 'cild' },
    kanat: { stem: 'kanad' },
    kâğıt: { stem: 'kâğıd' },
    kilit: { stem: 'kilid' },
    kurt: { stem: 'kurd' },
    renk: { stem: 'reng' },
    tat: { stem: 'tad' },
    yoğurt: { stem: 'yoğurd' },
    bant: { stem: 'band' },
    grip: { stem: 'grib' },
    grup: { stem: 'grub' },
    nakit: { stem: 'nakd' },
    nohut: { stem: 'nohud' },
    vücut: { stem: 'vücud' },
    // Two vowels or more, and the last letter stays hard.
    otopark: { isHard: true },
    sandviç: { isHard: true },
    // A double consonant comes back.
    sır: { stem: 'sırr' },
    // Front endings after a back vowel.
    ampul: { isFront: true },
    gol: { isFront: true },
    harf: { isFront: true },
    hâl: { isFront: true },
    kalp: { stem: 'kalb', isFront: true },
    saat: { isFront: true },
    // su is the one noun with y in every buffer place.
    su: { stem: 'suy' },
    // Compounds that already end in "its".
    'ayak parmağı': { base: 'ayak parmak' },
    'akşam yemeği': { base: 'akşam yemek' },
    'baş ağrısı': { base: 'baş ağrı' },
    'bulaşık makinesi': { base: 'bulaşık makine' },
    buzdolabı: { base: 'buzdolap' },
    'cep telefonu': { base: 'cep telefon' },
    'çamaşır makinesi': { base: 'çamaşır makine' },
    'çalışma masası': { base: 'çalışma masa' },
    'diş fırçası': { base: 'diş fırça' },
    'doğum günü': { base: 'doğum gün' },
    gökyüzü: { base: 'gökyüz' },
    'hafta sonu': { base: 'hafta son' },
    havaalanı: { base: 'havaalan' },
    'iş arkadaşı': { base: 'iş arkadaş' },
    'karın ağrısı': { base: 'karın ağrı' },
    'meyve suyu': { base: 'meyve su' },
    'oturma odası': { base: 'oturma oda' },
    'öğle yemeği': { base: 'öğle yemek' },
    soyadı: { base: 'soyad' },
    'spor salonu': { base: 'spor salon' },
    'trafik ışığı': { base: 'trafik ışık' },
    'yatak odası': { base: 'yatak oda' },
    'yemek odası': { base: 'yemek oda' },
    'yüzme havuzu': { base: 'yüzme havuz' },
    tereyağı: { base: 'tereyağ' },
    'çöp kutusu': { base: 'çöp kutu' },
    'para üstü': { base: 'para üst' },
    'benzin istasyonu': { base: 'benzin istasyon' },
    'gece yarısı': { base: 'gece yarı' },
    yılbaşı: { base: 'yılbaş' },
    'web sitesi': { base: 'web site' },
    'diş hekimi': { base: 'diş hekim' },
    'diş macunu': { base: 'diş macun' },
    'yara bandı': { base: 'yara bant' },
    'su ısıtıcısı': { base: 'su ısıtıcı' },
    'ev sahibi': { base: 'ev sahip' },
    balkabağı: { base: 'balkabak' },
    'iç çamaşırı': { base: 'iç çamaşır' },
    'alışveriş merkezi': { base: 'alışveriş merkez' },
    'belediye binası': { base: 'belediye bina' },
    'hayvanat bahçesi': { base: 'hayvanat bahçe' },
    'sırt çantası': { base: 'sırt çanta' },
    'posta kutusu': { base: 'posta kutu' },
    'gün doğumu': { base: 'gün doğum' },
    'gün batımı': { base: 'gün batım' },
    'yıl dönümü': { base: 'yıl dönüm' },
    'bilim insanı': { base: 'bilim insan' },
    'iş görüşmesi': { base: 'iş görüşme' },
    'dil bilgisi': { base: 'dil bilgi' },
    anaokulu: { base: 'anaokul' },
    'diş ağrısı': { base: 'diş ağrı' },
    gözyaşı: { base: 'gözyaş' },
    'güneş kremi': { base: 'güneş krem' },
    'iskambil kâğıdı': { base: 'iskambil kâğıt' },
    'müzik grubu': { base: 'müzik grup' },
    'müzik aleti': { base: 'müzik alet' },
    'kutu oyunu': { base: 'kutu oyun' },
    'oyun parkı': { base: 'oyun park' },
    'köpek balığı': { base: 'köpek balık' },
    gökkuşağı: { base: 'gökkuşak' },
    'gök gürültüsü': { base: 'gök gürültü' },
    'hava durumu': { base: 'hava durum' },
    'sığır eti': { base: 'sığır et' },
    'kuzu eti': { base: 'kuzu et' },
    'domuz eti': { base: 'domuz et' },
    'fotoğraf makinesi': { base: 'fotoğraf makine' },
    'iş günü': { base: 'iş gün' },
  }),
);

/** Stem to the stem before -yor and its vowel. */
export interface TurkishYorStem {
  stem: string;
  vowel: string;
}

export const TR_VERBS = new Map(
  Object.entries<TurkishYorStem>({
    de: { stem: 'd', vowel: 'i' },
    et: { stem: 'ed', vowel: 'i' },
    git: { stem: 'gid', vowel: 'i' },
    hisset: { stem: 'hissed', vowel: 'i' },
    kaybet: { stem: 'kaybed', vowel: 'i' },
    kaydet: { stem: 'kayded', vowel: 'i' },
    affet: { stem: 'affed', vowel: 'i' },
    reddet: { stem: 'redded', vowel: 'i' },
    seyret: { stem: 'seyred', vowel: 'i' },
    tat: { stem: 'tad', vowel: 'ı' },
    ye: { stem: 'y', vowel: 'i' },
  }),
);
