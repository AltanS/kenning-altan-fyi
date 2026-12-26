/** Irregular English forms, written by hand. */

export const EN_PLURALS = new Map(
  Object.entries<string>({
    child: 'children',
    crossroads: 'crossroads',
    deer: 'deer',
    dice: 'dice',
    'father-in-law': 'fathers-in-law',
    fish: 'fish',
    foot: 'feet',
    grandchild: 'grandchildren',
    half: 'halves',
    hero: 'heroes',
    knife: 'knives',
    leaf: 'leaves',
    life: 'lives',
    man: 'men',
    'mother-in-law': 'mothers-in-law',
    mouse: 'mice',
    person: 'people',
    potato: 'potatoes',
    scarf: 'scarves',
    series: 'series',
    sheep: 'sheep',
    shelf: 'shelves',
    stomach: 'stomachs',
    tomato: 'tomatoes',
    tooth: 'teeth',
    volcano: 'volcanoes',
    wife: 'wives',
    wolf: 'wolves',
    woman: 'women',
  }),
);

/** Longer verbs with the stress on the last syllable, and British travel, travelling. */
export const EN_DOUBLED: ReadonlySet<string> = new Set(['cancel', 'forget', 'prefer', 'regret', 'travel']);

export interface EnglishVerb {
  past: string;
  part: string;
  she?: string;
  ing?: string;
}

export const EN_VERBS = new Map(
  Object.entries<EnglishVerb>({
    be: { past: 'was', part: 'been', she: 'is' },
    bite: { past: 'bit', part: 'bitten' },
    break: { past: 'broke', part: 'broken' },
    bring: { past: 'brought', part: 'brought' },
    build: { past: 'built', part: 'built' },
    buy: { past: 'bought', part: 'bought' },
    choose: { past: 'chose', part: 'chosen' },
    come: { past: 'came', part: 'come' },
    cut: { past: 'cut', part: 'cut' },
    do: { past: 'did', part: 'done' },
    draw: { past: 'drew', part: 'drawn' },
    drink: { past: 'drank', part: 'drunk' },
    drive: { past: 'drove', part: 'driven' },
    eat: { past: 'ate', part: 'eaten' },
    fall: { past: 'fell', part: 'fallen' },
    feel: { past: 'felt', part: 'felt' },
    find: { past: 'found', part: 'found' },
    fly: { past: 'flew', part: 'flown' },
    forget: { past: 'forgot', part: 'forgotten' },
    forgive: { past: 'forgave', part: 'forgiven' },
    get: { past: 'got', part: 'got' },
    give: { past: 'gave', part: 'given' },
    go: { past: 'went', part: 'gone' },
    grow: { past: 'grew', part: 'grown' },
    hang: { past: 'hung', part: 'hung' },
    have: { past: 'had', part: 'had', she: 'has' },
    hear: { past: 'heard', part: 'heard' },
    hurt: { past: 'hurt', part: 'hurt' },
    know: { past: 'knew', part: 'known' },
    leave: { past: 'left', part: 'left' },
    lend: { past: 'lent', part: 'lent' },
    // To lie, to say what is not true, is regular.
    'lie down': { past: 'lay', part: 'lain' },
    lose: { past: 'lost', part: 'lost' },
    mean: { past: 'meant', part: 'meant' },
    make: { past: 'made', part: 'made' },
    meet: { past: 'met', part: 'met' },
    pay: { past: 'paid', part: 'paid' },
    put: { past: 'put', part: 'put' },
    read: { past: 'read', part: 'read' },
    ride: { past: 'rode', part: 'ridden' },
    run: { past: 'ran', part: 'run' },
    say: { past: 'said', part: 'said' },
    see: { past: 'saw', part: 'seen' },
    sell: { past: 'sold', part: 'sold' },
    send: { past: 'sent', part: 'sent' },
    shine: { past: 'shone', part: 'shone' },
    sing: { past: 'sang', part: 'sung' },
    sit: { past: 'sat', part: 'sat' },
    sleep: { past: 'slept', part: 'slept' },
    speak: { past: 'spoke', part: 'spoken' },
    spend: { past: 'spent', part: 'spent' },
    stand: { past: 'stood', part: 'stood' },
    swim: { past: 'swam', part: 'swum' },
    take: { past: 'took', part: 'taken' },
    teach: { past: 'taught', part: 'taught' },
    tell: { past: 'told', part: 'told' },
    think: { past: 'thought', part: 'thought' },
    understand: { past: 'understood', part: 'understood' },
    wake: { past: 'woke', part: 'woken' },
    wear: { past: 'wore', part: 'worn' },
    win: { past: 'won', part: 'won' },
    write: { past: 'wrote', part: 'written' },
  }),
);

export interface EnglishComparative {
  comp: string;
  sup: string;
}

export const EN_COMPARATIVES = new Map(
  Object.entries<EnglishComparative>({
    'a lot of': { comp: 'more', sup: 'most' },
    bad: { comp: 'worse', sup: 'worst' },
    good: { comp: 'better', sup: 'best' },
    little: { comp: 'less', sup: 'least' },
  }),
);
