/** The generators against forms written by hand: regular words, and the hard cases of each language. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { plain } from '#app/lib/lang';
import { englishAdjective, englishNoun, englishVerb } from './english.ts';
import type { Forms } from './forms.ts';
import { germanNoun, germanVerb } from './german.ts';
import { ink } from './ink.ts';
import { spanishAdjective, spanishNoun, spanishVerb } from './spanish.ts';
import { turkishNoun, turkishVerb } from './turkish.ts';

const show = (forms: Forms, slots: readonly string[]): string => slots.map((slot) => plain(forms[slot] ?? '?')).join(', ');

/** One row per word: the lemma, a colon, and the expected forms in the order of the slots. */
function checkRows(table: string, slots: readonly string[], make: (lemma: string) => Forms): void {
  for (const row of table.trim().split('\n')) {
    const [lemma = '', expected = ''] = row.trim().split(': ');
    it(lemma, () => assert.equal(show(make(lemma), slots), expected));
  }
}

describe('Turkish nouns', () => {
  const slots = ['pl', 'acc.sg', 'dat.sg', 'loc.sg', 'abl.sg', 'gen.sg', 'poss.1sg', 'poss.2sg', 'poss.3sg'];
  checkRows(
    `
    ev: evler, evi, eve, evde, evden, evin, evim, evin, evi
    okul: okullar, okulu, okula, okulda, okuldan, okulun, okulum, okulun, okulu
    gün: günler, günü, güne, günde, günden, günün, günüm, günün, günü
    kız: kızlar, kızı, kıza, kızda, kızdan, kızın, kızım, kızın, kızı
    araba: arabalar, arabayı, arabaya, arabada, arabadan, arabanın, arabam, araban, arabası
    kedi: kediler, kediyi, kediye, kedide, kediden, kedinin, kedim, kedin, kedisi
    ütü: ütüler, ütüyü, ütüye, ütüde, ütüden, ütünün, ütüm, ütün, ütüsü
    kutu: kutular, kutuyu, kutuya, kutuda, kutudan, kutunun, kutum, kutun, kutusu
    kitap: kitaplar, kitabı, kitaba, kitapta, kitaptan, kitabın, kitabım, kitabın, kitabı
    ağaç: ağaçlar, ağacı, ağaca, ağaçta, ağaçtan, ağacın, ağacım, ağacın, ağacı
    köpek: köpekler, köpeği, köpeğe, köpekte, köpekten, köpeğin, köpeğim, köpeğin, köpeği
    çocuk: çocuklar, çocuğu, çocuğa, çocukta, çocuktan, çocuğun, çocuğum, çocuğun, çocuğu
    renk: renkler, rengi, renge, renkte, renkten, rengin, rengim, rengin, rengi
    top: toplar, topu, topa, topta, toptan, topun, topum, topun, topu
    süt: sütler, sütü, süte, sütte, sütten, sütün, sütüm, sütün, sütü
    kâğıt: kâğıtlar, kâğıdı, kâğıda, kâğıtta, kâğıttan, kâğıdın, kâğıdım, kâğıdın, kâğıdı
    vücut: vücutlar, vücudu, vücuda, vücutta, vücuttan, vücudun, vücudum, vücudun, vücudu
    grup: gruplar, grubu, gruba, grupta, gruptan, grubun, grubum, grubun, grubu
    sandviç: sandviçler, sandviçi, sandviçe, sandviçte, sandviçten, sandviçin, sandviçim, sandviçin, sandviçi
    müzik: müzikler, müziği, müziğe, müzikte, müzikten, müziğin, müziğim, müziğin, müziği
    cevap: cevaplar, cevabı, cevaba, cevapta, cevaptan, cevabın, cevabım, cevabın, cevabı
    göl: göller, gölü, göle, gölde, gölden, gölün, gölüm, gölün, gölü
    et: etler, eti, ete, ette, etten, etin, etim, etin, eti
    karın: karınlar, karnı, karna, karında, karından, karnın, karnım, karnın, karnı
    akıl: akıllar, aklı, akla, akılda, akıldan, aklın, aklım, aklın, aklı
    resim: resimler, resmi, resme, resimde, resimden, resmin, resmim, resmin, resmi
    nehir: nehirler, nehri, nehre, nehirde, nehirden, nehrin, nehrim, nehrin, nehri
    burun: burunlar, burnu, burna, burunda, burundan, burnun, burnum, burnun, burnu
    ağız: ağızlar, ağzı, ağza, ağızda, ağızdan, ağzın, ağzım, ağzın, ağzı
    şehir: şehirler, şehri, şehre, şehirde, şehirden, şehrin, şehrim, şehrin, şehri
    isim: isimler, ismi, isme, isimde, isimden, ismin, ismim, ismin, ismi
    oğul: oğullar, oğlu, oğla, oğulda, oğuldan, oğlun, oğlum, oğlun, oğlu
    su: sular, suyu, suya, suda, sudan, suyun, suyum, suyun, suyu
    saat: saatler, saati, saate, saatte, saatten, saatin, saatim, saatin, saati
    kalp: kalpler, kalbi, kalbe, kalpte, kalpten, kalbin, kalbim, kalbin, kalbi
    gol: goller, golü, gole, golde, golden, golün, golüm, golün, golü
    otobüs: otobüsler, otobüsü, otobüse, otobüste, otobüsten, otobüsün, otobüsüm, otobüsün, otobüsü
    dükkân: dükkânlar, dükkânı, dükkâna, dükkânda, dükkândan, dükkânın, dükkânım, dükkânın, dükkânı
    erkek kardeş: erkek kardeşler, erkek kardeşi, erkek kardeşe, erkek kardeşte, erkek kardeşten, erkek kardeşin, erkek kardeşim, erkek kardeşin, erkek kardeşi
    yatak odası: yatak odaları, yatak odasını, yatak odasına, yatak odasında, yatak odasından, yatak odasının, yatak odam, yatak odan, yatak odası
    doğum günü: doğum günleri, doğum gününü, doğum gününe, doğum gününde, doğum gününden, doğum gününün, doğum günüm, doğum günün, doğum günü
    meyve suyu: meyve suları, meyve suyunu, meyve suyuna, meyve suyunda, meyve suyundan, meyve suyunun, meyve suyum, meyve suyun, meyve suyu
    buzdolabı: buzdolapları, buzdolabını, buzdolabına, buzdolabında, buzdolabından, buzdolabının, buzdolabım, buzdolabın, buzdolabı
    sığır eti: sığır etleri, sığır etini, sığır etine, sığır etinde, sığır etinden, sığır etinin, sığır etim, sığır etin, sığır eti
    fotoğraf makinesi: fotoğraf makineleri, fotoğraf makinesini, fotoğraf makinesine, fotoğraf makinesinde, fotoğraf makinesinden, fotoğraf makinesinin, fotoğraf makinem, fotoğraf makinen, fotoğraf makinesi
    `,
    slots,
    turkishNoun,
  );
  it('stops at a phrase that ends like a compound and has no base', () => assert.throws(() => turkishNoun('keçi eti'), /add its base/u));
});

describe('Turkish verbs', () => {
  checkRows(
    `
    gelmek: geliyorum, geliyorsunuz, geliyorlar, gelmiyor, geldim, geldi, geldiniz, geldiler
    almak: alıyorum, alıyorsunuz, alıyorlar, almıyor, aldım, aldı, aldınız, aldılar
    görmek: görüyorum, görüyorsunuz, görüyorlar, görmüyor, gördüm, gördü, gördünüz, gördüler
    okumak: okuyorum, okuyorsunuz, okuyorlar, okumuyor, okudum, okudu, okudunuz, okudular
    uyumak: uyuyorum, uyuyorsunuz, uyuyorlar, uyumuyor, uyudum, uyudu, uyudunuz, uyudular
    beklemek: bekliyorum, bekliyorsunuz, bekliyorlar, beklemiyor, bekledim, bekledi, beklediniz, beklediler
    başlamak: başlıyorum, başlıyorsunuz, başlıyorlar, başlamıyor, başladım, başladı, başladınız, başladılar
    söylemek: söylüyorum, söylüyorsunuz, söylüyorlar, söylemiyor, söyledim, söyledi, söylediniz, söylediler
    oynamak: oynuyorum, oynuyorsunuz, oynuyorlar, oynamıyor, oynadım, oynadı, oynadınız, oynadılar
    yemek: yiyorum, yiyorsunuz, yiyorlar, yemiyor, yedim, yedi, yediniz, yediler
    demek: diyorum, diyorsunuz, diyorlar, demiyor, dedim, dedi, dediniz, dediler
    gitmek: gidiyorum, gidiyorsunuz, gidiyorlar, gitmiyor, gittim, gitti, gittiniz, gittiler
    yapmak: yapıyorum, yapıyorsunuz, yapıyorlar, yapmıyor, yaptım, yaptı, yaptınız, yaptılar
    konuşmak: konuşuyorum, konuşuyorsunuz, konuşuyorlar, konuşmuyor, konuştum, konuştu, konuştunuz, konuştular
    çalışmak: çalışıyorum, çalışıyorsunuz, çalışıyorlar, çalışmıyor, çalıştım, çalıştı, çalıştınız, çalıştılar
    içmek: içiyorum, içiyorsunuz, içiyorlar, içmiyor, içtim, içti, içtiniz, içtiler
    yüzmek: yüzüyorum, yüzüyorsunuz, yüzüyorlar, yüzmüyor, yüzdüm, yüzdü, yüzdünüz, yüzdüler
    unutmak: unutuyorum, unutuyorsunuz, unutuyorlar, unutmuyor, unuttum, unuttu, unuttunuz, unuttular
    yazmak: yazıyorum, yazıyorsunuz, yazıyorlar, yazmıyor, yazdım, yazdı, yazdınız, yazdılar
    anlamak: anlıyorum, anlıyorsunuz, anlıyorlar, anlamıyor, anladım, anladı, anladınız, anladılar
    istemek: istiyorum, istiyorsunuz, istiyorlar, istemiyor, istedim, istedi, istediniz, istediler
    tatmak: tadıyorum, tadıyorsunuz, tadıyorlar, tatmıyor, tattım, tattı, tattınız, tattılar
    hissetmek: hissediyorum, hissediyorsunuz, hissediyorlar, hissetmiyor, hissettim, hissetti, hissettiniz, hissettiler
    yardım etmek: yardım ediyorum, yardım ediyorsunuz, yardım ediyorlar, yardım etmiyor, yardım ettim, yardım etti, yardım ettiniz, yardım ettiler
    yemek yapmak: yemek yapıyorum, yemek yapıyorsunuz, yemek yapıyorlar, yemek yapmıyor, yemek yaptım, yemek yaptı, yemek yaptınız, yemek yaptılar
    araba kullanmak: araba kullanıyorum, araba kullanıyorsunuz, araba kullanıyorlar, araba kullanmıyor, araba kullandım, araba kullandı, araba kullandınız, araba kullandılar
    `,
    ['yor.1sg', 'yor.2pl', 'yor.3pl', 'neg.yor.3sg', 'past.1sg', 'past.3sg', 'past.2pl', 'past.3pl'],
    turkishVerb,
  );

  const persons = ['1sg', '2sg', '3sg', '1pl', '2pl', '3pl'];
  it('says whose teeth, in every person', () => {
    const forms = turkishVerb('dişlerini fırçalamak');
    assert.equal(
      show(forms, persons.map((person) => 'yor.' + person)),
      'dişlerimi fırçalıyorum, dişlerini fırçalıyorsun, dişlerini fırçalıyor, dişlerimizi fırçalıyoruz, dişlerinizi fırçalıyorsunuz, dişlerini fırçalıyorlar',
    );
    assert.equal(
      show(forms, persons.map((person) => 'past.' + person)),
      'dişlerimi fırçaladım, dişlerini fırçaladın, dişlerini fırçaladı, dişlerimizi fırçaladık, dişlerinizi fırçaladınız, dişlerini fırçaladılar',
    );
    assert.equal(forms['yor.1pl'], 'dişler|imizi| fırçal|ıyoruz|');
  });
  it('leaves the taste of something else alone', () => assert.equal(show(turkishVerb('tadını çıkarmak'), ['yor.1sg', 'yor.1pl']), 'tadını çıkarıyorum, tadını çıkarıyoruz'));
});

describe('German verbs', () => {
  const slots = ['pres.ich', 'pres.du', 'pres.er', 'pres.wir', 'pres.ihr', 'pres.sie', 'part'];
  checkRows(
    `
    machen: mache, machst, macht, machen, macht, machen, gemacht
    wohnen: wohne, wohnst, wohnt, wohnen, wohnt, wohnen, gewohnt
    lernen: lerne, lernst, lernt, lernen, lernt, lernen, gelernt
    arbeiten: arbeite, arbeitest, arbeitet, arbeiten, arbeitet, arbeiten, gearbeitet
    warten: warte, wartest, wartet, warten, wartet, warten, gewartet
    baden: bade, badest, badet, baden, badet, baden, gebadet
    öffnen: öffne, öffnest, öffnet, öffnen, öffnet, öffnen, geöffnet
    zeichnen: zeichne, zeichnest, zeichnet, zeichnen, zeichnet, zeichnen, gezeichnet
    atmen: atme, atmest, atmet, atmen, atmet, atmen, geatmet
    tanzen: tanze, tanzt, tanzt, tanzen, tanzt, tanzen, getanzt
    reisen: reise, reist, reist, reisen, reist, reisen, gereist
    küssen: küsse, küsst, küsst, küssen, küsst, küssen, geküsst
    sammeln: sammle, sammelst, sammelt, sammeln, sammelt, sammeln, gesammelt
    lächeln: lächle, lächelst, lächelt, lächeln, lächelt, lächeln, gelächelt
    feiern: feiere, feierst, feiert, feiern, feiert, feiern, gefeiert
    besuchen: besuche, besuchst, besucht, besuchen, besucht, besuchen, besucht
    erzählen: erzähle, erzählst, erzählt, erzählen, erzählt, erzählen, erzählt
    verkaufen: verkaufe, verkaufst, verkauft, verkaufen, verkauft, verkaufen, verkauft
    reparieren: repariere, reparierst, repariert, reparieren, repariert, reparieren, repariert
    wiederholen: wiederhole, wiederholst, wiederholt, wiederholen, wiederholt, wiederholen, wiederholt
    sprechen: spreche, sprichst, spricht, sprechen, sprecht, sprechen, gesprochen
    lesen: lese, liest, liest, lesen, lest, lesen, gelesen
    essen: esse, isst, isst, essen, esst, essen, gegessen
    geben: gebe, gibst, gibt, geben, gebt, geben, gegeben
    nehmen: nehme, nimmst, nimmt, nehmen, nehmt, nehmen, genommen
    schlafen: schlafe, schläfst, schläft, schlafen, schlaft, schlafen, geschlafen
    laufen: laufe, läufst, läuft, laufen, lauft, laufen, gelaufen
    waschen: wasche, wäschst, wäscht, waschen, wascht, waschen, gewaschen
    treffen: treffe, triffst, trifft, treffen, trefft, treffen, getroffen
    schreiben: schreibe, schreibst, schreibt, schreiben, schreibt, schreiben, geschrieben
    finden: finde, findest, findet, finden, findet, finden, gefunden
    streiten: streite, streitest, streitet, streiten, streitet, streiten, gestritten
    denken: denke, denkst, denkt, denken, denkt, denken, gedacht
    wissen: weiß, weißt, weiß, wissen, wisst, wissen, gewusst
    wollen: will, willst, will, wollen, wollt, wollen, gewollt
    mögen: mag, magst, mag, mögen, mögt, mögen, gemocht
    haben: habe, hast, hat, haben, habt, haben, gehabt
    tun: tue, tust, tut, tun, tut, tun, getan
    sein: bin, bist, ist, sind, seid, sind, gewesen
    können: kann, kannst, kann, können, könnt, können, gekonnt
    müssen: muss, musst, muss, müssen, müsst, müssen, gemusst
    heißen: heiße, heißt, heißt, heißen, heißt, heißen, geheißen
    bleiben: bleibe, bleibst, bleibt, bleiben, bleibt, bleiben, geblieben
    liegen: liege, liegst, liegt, liegen, liegt, liegen, gelegen
    sitzen: sitze, sitzt, sitzt, sitzen, sitzt, sitzen, gesessen
    hängen: hänge, hängst, hängt, hängen, hängt, hängen, gehangen
    gefallen: gefalle, gefällst, gefällt, gefallen, gefallt, gefallen, gefallen
    bestehen: bestehe, bestehst, besteht, bestehen, besteht, bestehen, bestanden
    gewinnen: gewinne, gewinnst, gewinnt, gewinnen, gewinnt, gewinnen, gewonnen
    vergessen: vergesse, vergisst, vergisst, vergessen, vergesst, vergessen, vergessen
    verstehen: verstehe, verstehst, versteht, verstehen, versteht, verstehen, verstanden
    vergehen: vergehe, vergehst, vergeht, vergehen, vergeht, vergehen, vergangen
    verbringen: verbringe, verbringst, verbringt, verbringen, verbringt, verbringen, verbracht
    versprechen: verspreche, versprichst, verspricht, versprechen, versprecht, versprechen, versprochen
    unterschreiben: unterschreibe, unterschreibst, unterschreibt, unterschreiben, unterschreibt, unterschreiben, unterschrieben
    aufstehen: stehe auf, stehst auf, steht auf, stehen auf, steht auf, stehen auf, aufgestanden
    anrufen: rufe an, rufst an, ruft an, rufen an, ruft an, rufen an, angerufen
    abholen: hole ab, holst ab, holt ab, holen ab, holt ab, holen ab, abgeholt
    mitkommen: komme mit, kommst mit, kommt mit, kommen mit, kommt mit, kommen mit, mitgekommen
    einladen: lade ein, lädst ein, lädt ein, laden ein, ladet ein, laden ein, eingeladen
    anfangen: fange an, fängst an, fängt an, fangen an, fangt an, fangen an, angefangen
    einkaufen: kaufe ein, kaufst ein, kauft ein, kaufen ein, kauft ein, kaufen ein, eingekauft
    fernsehen: sehe fern, siehst fern, sieht fern, sehen fern, seht fern, sehen fern, ferngesehen
    kennenlernen: lerne kennen, lernst kennen, lernt kennen, lernen kennen, lernt kennen, lernen kennen, kennengelernt
    anprobieren: probiere an, probierst an, probiert an, probieren an, probiert an, probieren an, anprobiert
    zu Fuß gehen: gehe zu Fuß, gehst zu Fuß, geht zu Fuß, gehen zu Fuß, geht zu Fuß, gehen zu Fuß, zu Fuß gegangen
    sich setzen: setze mich, setzt dich, setzt sich, setzen uns, setzt euch, setzen sich, gesetzt
    sich ausruhen: ruhe mich aus, ruhst dich aus, ruht sich aus, ruhen uns aus, ruht euch aus, ruhen sich aus, ausgeruht
    sich die Zähne putzen: putze mir die Zähne, putzt dir die Zähne, putzt sich die Zähne, putzen uns die Zähne, putzt euch die Zähne, putzen sich die Zähne, die Zähne geputzt
    `,
    slots,
    (lemma) => germanVerb(lemma).forms,
  );

  it('names the helper and the separable part', () => {
    assert.equal(germanVerb('gehen').aux, 'sein');
    assert.equal(germanVerb('aufstehen').aux, 'sein');
    assert.equal(germanVerb('bleiben').aux, 'sein');
    assert.equal(germanVerb('sein').aux, 'sein');
    assert.equal(germanVerb('zu Fuß gehen').aux, 'sein');
    assert.equal(germanVerb('anrufen').aux, 'haben');
    assert.equal(germanVerb('anrufen').sep, 'an');
    assert.equal(germanVerb('verstehen').sep, undefined);
  });
});

describe('German nouns', () => {
  const plurals = 'Kind Kinder Kindern, Mann Männer Männern, Tisch Tische Tischen, Frau Frauen Frauen, Auto Autos Autos, Lehrer Lehrer Lehrern, Garten Gärten Gärten, Apfel Äpfel Äpfeln';
  for (const row of plurals.split(', ')) {
    const [lemma = '', plural = '', dative = ''] = row.split(' ');
    it(lemma, () => assert.equal(show(germanNoun(lemma, plural), ['pl', 'dat.pl']), plural + ', ' + dative));
  }
  it('has no plural when nobody counts it', () => assert.deepEqual(germanNoun('Milch', null), {}));
});

describe('Spanish verbs', () => {
  checkRows(
    `
    hablar: hablo, habla, hablamos, habláis, hablan, hablé, habló, hablaron, hablado, hablando
    comer: como, come, comemos, coméis, comen, comí, comió, comieron, comido, comiendo
    vivir: vivo, vive, vivimos, vivís, viven, viví, vivió, vivieron, vivido, viviendo
    buscar: busco, busca, buscamos, buscáis, buscan, busqué, buscó, buscaron, buscado, buscando
    llegar: llego, llega, llegamos, llegáis, llegan, llegué, llegó, llegaron, llegado, llegando
    empezar: empiezo, empieza, empezamos, empezáis, empiezan, empecé, empezó, empezaron, empezado, empezando
    coger: cojo, coge, cogemos, cogéis, cogen, cogí, cogió, cogieron, cogido, cogiendo
    cerrar: cierro, cierra, cerramos, cerráis, cierran, cerré, cerró, cerraron, cerrado, cerrando
    recomendar: recomiendo, recomienda, recomendamos, recomendáis, recomiendan, recomendé, recomendó, recomendaron, recomendado, recomendando
    encontrar: encuentro, encuentra, encontramos, encontráis, encuentran, encontré, encontró, encontraron, encontrado, encontrando
    jugar: juego, juega, jugamos, jugáis, juegan, jugué, jugó, jugaron, jugado, jugando
    volver: vuelvo, vuelve, volvemos, volvéis, vuelven, volví, volvió, volvieron, vuelto, volviendo
    pedir: pido, pide, pedimos, pedís, piden, pedí, pidió, pidieron, pedido, pidiendo
    dormir: duermo, duerme, dormimos, dormís, duermen, dormí, durmió, durmieron, dormido, durmiendo
    preferir: prefiero, prefiere, preferimos, preferís, prefieren, preferí, prefirió, prefirieron, preferido, prefiriendo
    corregir: corrijo, corrige, corregimos, corregís, corrigen, corregí, corrigió, corrigieron, corregido, corrigiendo
    ir: voy, va, vamos, vais, van, fui, fue, fueron, ido, yendo
    hacer: hago, hace, hacemos, hacéis, hacen, hice, hizo, hicieron, hecho, haciendo
    ser: soy, es, somos, sois, son, fui, fue, fueron, sido, siendo
    estar: estoy, está, estamos, estáis, están, estuve, estuvo, estuvieron, estado, estando
    poder: puedo, puede, podemos, podéis, pueden, pude, pudo, pudieron, podido, pudiendo
    tener que: tengo que, tiene que, tenemos que, tenéis que, tienen que, tuve que, tuvo que, tuvieron que, tenido que, teniendo que
    tener: tengo, tiene, tenemos, tenéis, tienen, tuve, tuvo, tuvieron, tenido, teniendo
    venir: vengo, viene, venimos, venís, vienen, vine, vino, vinieron, venido, viniendo
    querer: quiero, quiere, queremos, queréis, quieren, quise, quiso, quisieron, querido, queriendo
    poner: pongo, pone, ponemos, ponéis, ponen, puse, puso, pusieron, puesto, poniendo
    decir: digo, dice, decimos, decís, dicen, dije, dijo, dijeron, dicho, diciendo
    dar: doy, da, damos, dais, dan, di, dio, dieron, dado, dando
    ver: veo, ve, vemos, veis, ven, vi, vio, vieron, visto, viendo
    saber: sé, sabe, sabemos, sabéis, saben, supe, supo, supieron, sabido, sabiendo
    conocer: conozco, conoce, conocemos, conocéis, conocen, conocí, conoció, conocieron, conocido, conociendo
    conducir: conduzco, conduce, conducimos, conducís, conducen, conduje, condujo, condujeron, conducido, conduciendo
    oír: oigo, oye, oímos, oís, oyen, oí, oyó, oyeron, oído, oyendo
    leer: leo, lee, leemos, leéis, leen, leí, leyó, leyeron, leído, leyendo
    enviar: envío, envía, enviamos, enviáis, envían, envié, envió, enviaron, enviado, enviando
    escribir: escribo, escribe, escribimos, escribís, escriben, escribí, escribió, escribieron, escrito, escribiendo
    construir: construyo, construye, construimos, construís, construyen, construí, construyó, construyeron, construido, construyendo
    levantarse: me levanto, se levanta, nos levantamos, os levantáis, se levantan, me levanté, se levantó, se levantaron, levantado, levantándose
    sentirse: me siento, se siente, nos sentimos, os sentís, se sienten, me sentí, se sintió, se sintieron, sentido, sintiéndose
    reírse: me río, se ríe, nos reímos, os reís, se ríen, me reí, se rio, se rieron, reído, riéndose
    ver la televisión: veo la televisión, ve la televisión, vemos la televisión, veis la televisión, ven la televisión, vi la televisión, vio la televisión, vieron la televisión, visto la televisión, viendo la televisión
    estar sentado: estoy sentado, está sentado, estamos sentados, estáis sentados, están sentados, estuve sentado, estuvo sentado, estuvieron sentados, estado sentado, estando sentado
    estar de pie: estoy de pie, está de pie, estamos de pie, estáis de pie, están de pie, estuve de pie, estuvo de pie, estuvieron de pie, estado de pie, estando de pie
    `,
    ['pres.yo', 'pres.el', 'pres.nosotros', 'pres.vosotros', 'pres.ellos', 'indef.yo', 'indef.el', 'indef.ellos', 'part', 'ger'],
    spanishVerb,
  );
});

describe('Spanish nouns and adjectives', () => {
  checkRows(
    `
    casa: casas
    café: cafés
    sofá: sofás
    ciudad: ciudades
    flor: flores
    mes: meses
    lápiz: lápices
    pez: peces
    estación: estaciones
    autobús: autobuses
    jardín: jardines
    lunes: lunes
    paraguas: paraguas
    cumpleaños: cumpleaños
    país: países
    examen: exámenes
    joven: jóvenes
    fin de semana: fines de semana
    correo electrónico: correos electrónicos
    página web: páginas web
    `,
    ['pl'],
    spanishNoun,
  );
  checkRows(
    `
    rojo: roja, rojos, rojas
    grande: grande, grandes, grandes
    azul: azul, azules, azules
    feliz: feliz, felices, felices
    marrón: marrón, marrones, marrones
    trabajador: trabajadora, trabajadores, trabajadoras
    mejor: mejor, mejores, mejores
    rosa: rosa, rosas, rosas
    `,
    ['f', 'pl', 'f.pl'],
    spanishAdjective,
  );
});

describe('English', () => {
  checkRows(
    `
    work: works, working, worked, worked
    watch: watches, watching, watched, watched
    study: studies, studying, studied, studied
    play: plays, playing, played, played
    love: loves, loving, loved, loved
    stop: stops, stopping, stopped, stopped
    open: opens, opening, opened, opened
    visit: visits, visiting, visited, visited
    travel: travels, travelling, travelled, travelled
    forget: forgets, forgetting, forgot, forgotten
    die: dies, dying, died, died
    see: sees, seeing, saw, seen
    go: goes, going, went, gone
    do: does, doing, did, done
    make: makes, making, made, made
    have a shower: has a shower, having a shower, had a shower, had a shower
    buy: buys, buying, bought, bought
    write: writes, writing, wrote, written
    swim: swims, swimming, swam, swum
    run: runs, running, ran, run
    read: reads, reading, read, read
    put: puts, putting, put, put
    get up: gets up, getting up, got up, got up
    look at: looks at, looking at, looked at, looked at
    take: takes, taking, took, taken
    think: thinks, thinking, thought, thought
    pay: pays, paying, paid, paid
    meet: meets, meeting, met, met
    know: knows, knowing, knew, known
    drink: drinks, drinking, drank, drunk
    speak: speaks, speaking, spoke, spoken
    show: shows, showing, showed, showed
    fix: fixes, fixing, fixed, fixed
    be born: is born, being born, was born, been born
    lie: lies, lying, lied, lied
    lie down: lies down, lying down, lay down, lain down
    brush your teeth: brushes her teeth, brushing your teeth, brushed your teeth, brushed your teeth
    `,
    ['pres.she', 'ing', 'past', 'part'],
    englishVerb,
  );
  checkRows(
    `
    book: books
    bus: buses
    glass: glasses
    box: boxes
    beach: beaches
    dish: dishes
    city: cities
    day: days
    key: keys
    knife: knives
    wife: wives
    leaf: leaves
    man: men
    woman: women
    child: children
    person: people
    foot: feet
    tooth: teeth
    mouse: mice
    fish: fish
    sheep: sheep
    tomato: tomatoes
    potato: potatoes
    photo: photos
    radio: radios
    stomach: stomachs
    mother-in-law: mothers-in-law
    grandchild: grandchildren
    bus stop: bus stops
    living room: living rooms
    `,
    ['pl'],
    englishNoun,
  );
  it('good, better, best', () => assert.equal(show(englishAdjective('good'), ['comp', 'sup']), 'better, best'));
});

describe('Inked parts', () => {
  const rows = [
    ['steh', 'stehe', 'steh|e|'],
    ['fahr', 'fährt', 'f|ä|hr|t|'],
    ['Haus', 'Häuser', 'H|ä|us|er|'],
    ['Tisch', 'Tisch', 'Tisch'],
    ['go', 'went', 'went'],
  ] as const;
  for (const [stem, form, marked] of rows) it(form, () => assert.equal(ink(stem, form), marked));
});
