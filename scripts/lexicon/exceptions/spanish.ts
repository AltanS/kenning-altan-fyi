/** Spanish forms that no rule gives, written by hand. */

export const ES_PLURALS = new Map(
  Object.entries<string>({
    champú: 'champús',
    cómic: 'cómics',
    currículum: 'currículums',
    examen: 'exámenes',
    jersey: 'jerséis',
    joven: 'jóvenes',
    carácter: 'caracteres',
    país: 'países',
    pícnic: 'pícnics',
    sofá: 'sofás',
    web: 'web',
  }),
);

/** f, pl, f.pl. */
export const ES_ADJECTIVES = new Map(
  Object.entries<string>({
    egoísta: 'egoísta egoístas egoístas',
    naranja: 'naranja naranjas naranjas',
    rosa: 'rosa rosas rosas',
  }),
);

/** The last such vowel of the stem changes in yo, tú, él, ellos. */
export const ES_VOWEL_CHANGE = new Map(
  Object.entries<string>({
    acostar: 'o>ue',
    aprobar: 'o>ue',
    arrepentir: 'e>ie',
    cerrar: 'e>ie',
    colgar: 'o>ue',
    contar: 'o>ue',
    corregir: 'e>i',
    costar: 'o>ue',
    despertar: 'e>ie',
    divertir: 'e>ie',
    doler: 'o>ue',
    dormir: 'o>ue',
    elegir: 'e>i',
    empezar: 'e>ie',
    encender: 'e>ie',
    encontrar: 'o>ue',
    entender: 'e>ie',
    hervir: 'e>ie',
    jugar: 'u>ue',
    mentir: 'e>ie',
    morder: 'o>ue',
    morir: 'o>ue',
    mostrar: 'o>ue',
    pedir: 'e>i',
    pensar: 'e>ie',
    perder: 'e>ie',
    preferir: 'e>ie',
    probar: 'o>ue',
    recomendar: 'e>ie',
    recordar: 'o>ue',
    regar: 'e>ie',
    repetir: 'e>i',
    resolver: 'o>ue',
    sentar: 'e>ie',
    sentir: 'e>ie',
    soñar: 'o>ue',
    volar: 'o>ue',
    volver: 'o>ue',
  }),
);

/** Only what differs. `yo` alone when the rest of the present is regular. */
export interface SpanishVerb {
  yo?: string;
  pres?: string;
  indef?: string;
  part?: string;
  ger?: string;
}

export const ES_VERBS = new Map(
  Object.entries<SpanishVerb>({
    abrir: { part: 'abierto' },
    agradecer: { yo: 'agradezco' },
    andar: { indef: 'anduve anduviste anduvo anduvimos anduvisteis anduvieron' },
    caer: { yo: 'caigo', indef: 'caí caíste cayó caímos caísteis cayeron', part: 'caído', ger: 'cayendo' },
    conducir: { yo: 'conduzco', indef: 'conduje condujiste condujo condujimos condujisteis condujeron' },
    conocer: { yo: 'conozco' },
    confiar: { pres: 'confío confías confía confiamos confiáis confían' },
    construir: {
      pres: 'construyo construyes construye construimos construís construyen',
      indef: 'construí construiste construyó construimos construisteis construyeron',
      ger: 'construyendo',
    },
    continuar: { pres: 'continúo continúas continúa continuamos continuáis continúan' },
    crecer: { yo: 'crezco' },
    creer: { indef: 'creí creíste creyó creímos creísteis creyeron', part: 'creído', ger: 'creyendo' },
    dar: { pres: 'doy das da damos dais dan', indef: 'di diste dio dimos disteis dieron' },
    decir: { pres: 'digo dices dice decimos decís dicen', indef: 'dije dijiste dijo dijimos dijisteis dijeron', part: 'dicho', ger: 'diciendo' },
    describir: { part: 'descrito' },
    enviar: { pres: 'envío envías envía enviamos enviáis envían' },
    escribir: { part: 'escrito' },
    esquiar: { pres: 'esquío esquías esquía esquiamos esquiáis esquían' },
    estar: { pres: 'estoy estás está estamos estáis están', indef: 'estuve estuviste estuvo estuvimos estuvisteis estuvieron' },
    freír: { pres: 'frío fríes fríe freímos freís fríen', indef: 'freí freíste frio freímos freísteis frieron', part: 'frito', ger: 'friendo' },
    hacer: { yo: 'hago', indef: 'hice hiciste hizo hicimos hicisteis hicieron', part: 'hecho' },
    imprimir: { part: 'impreso' },
    ir: { pres: 'voy vas va vamos vais van', indef: 'fui fuiste fue fuimos fuisteis fueron', part: 'ido', ger: 'yendo' },
    leer: { indef: 'leí leíste leyó leímos leísteis leyeron', part: 'leído', ger: 'leyendo' },
    morir: { part: 'muerto' },
    nacer: { yo: 'nazco' },
    oír: { pres: 'oigo oyes oye oímos oís oyen', indef: 'oí oíste oyó oímos oísteis oyeron', part: 'oído', ger: 'oyendo' },
    oler: { pres: 'huelo hueles huele olemos oléis huelen' },
    poder: { pres: 'puedo puedes puede podemos podéis pueden', indef: 'pude pudiste pudo pudimos pudisteis pudieron', ger: 'pudiendo' },
    poner: { yo: 'pongo', indef: 'puse pusiste puso pusimos pusisteis pusieron', part: 'puesto' },
    querer: { pres: 'quiero quieres quiere queremos queréis quieren', indef: 'quise quisiste quiso quisimos quisisteis quisieron' },
    reír: { pres: 'río ríes ríe reímos reís ríen', indef: 'reí reíste rio reímos reísteis rieron', part: 'reído', ger: 'riendo' },
    resolver: { part: 'resuelto' },
    romper: { part: 'roto' },
    saber: { yo: 'sé', indef: 'supe supiste supo supimos supisteis supieron' },
    salir: { yo: 'salgo' },
    ser: { pres: 'soy eres es somos sois son', indef: 'fui fuiste fue fuimos fuisteis fueron', part: 'sido', ger: 'siendo' },
    sonreír: { pres: 'sonrío sonríes sonríe sonreímos sonreís sonríen', indef: 'sonreí sonreíste sonrió sonreímos sonreísteis sonrieron', part: 'sonreído', ger: 'sonriendo' },
    tener: { pres: 'tengo tienes tiene tenemos tenéis tienen', indef: 'tuve tuviste tuvo tuvimos tuvisteis tuvieron' },
    traducir: { yo: 'traduzco', indef: 'traduje tradujiste tradujo tradujimos tradujisteis tradujeron' },
    traer: { yo: 'traigo', indef: 'traje trajiste trajo trajimos trajisteis trajeron', part: 'traído', ger: 'trayendo' },
    venir: { pres: 'vengo vienes viene venimos venís vienen', indef: 'vine viniste vino vinimos vinisteis vinieron', ger: 'viniendo' },
    ver: { pres: 'veo ves ve vemos veis ven', indef: 'vi viste vio vimos visteis vieron', part: 'visto' },
    volver: { part: 'vuelto' },
  }),
);
