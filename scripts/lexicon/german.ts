/**
 * German forms. Gender and plural come from the entry, always by hand.
 * Weak verbs follow the rules here. Strong verbs, separable verbs and verbs with sein are in exceptions/german.ts.
 */
import { DE_SEIN, DE_SEPARABLE, DE_VERBS, type GermanVerb } from './exceptions/german.ts';
import { type Forms, lastWord } from './forms.ts';
import { ink, inked, joinInk } from './ink.ts';

/** Kinder, Kindern. Nothing is added after n or s. */
function dativePlural(plural: string): string {
  return /[ns]$/u.test(plural) ? plural : plural + 'n';
}

/** `plural` is null for a noun without one. A plural-only noun (Eltern) is its own plural. */
export function germanNoun(lemma: string, plural: string | null): Forms {
  return plural === null ? {} : { pl: ink(lemma, plural), 'dat.pl': ink(lemma, dativePlural(plural)) };
}

export function germanPluralNoun(lemma: string): Forms {
  return { pl: lemma, 'dat.pl': ink(lemma, dativePlural(lemma)) };
}

const PERSONS = ['ich', 'du', 'er', 'wir', 'ihr', 'sie'] as const;
type Person = (typeof PERSONS)[number];
const REFLEXIVE = { ich: 'mich', du: 'dich', er: 'sich', wir: 'uns', ihr: 'euch', sie: 'sich' } satisfies Record<Person, string>;
const REFLEXIVE_DATIVE = { ...REFLEXIVE, ich: 'mir', du: 'dir' } satisfies Record<Person, string>;
const NO_GE = /^(?:be|emp|ent|er|ge|miss|ver|zer|wieder|über|unter)|ieren$/u;

interface VerbParts {
  base: string;
  /** auf, Auto, zu Fuß: the part that goes to the end. */
  split: string;
  isReflexive: boolean;
}

function verbParts(lemma: string): VerbParts {
  const isReflexive = lemma.startsWith('sich ');
  const plain = isReflexive ? lemma.slice('sich '.length) : lemma;
  const { before, word } = lastWord(plain);
  const prefix = DE_SEPARABLE.get(word);
  if (prefix !== undefined) return { base: word.slice(prefix.length), split: prefix, isReflexive };
  return { base: word, split: before.trim(), isReflexive };
}

interface VerbTable {
  ich: string;
  du: string;
  er: string;
  wir: string;
  ihr: string;
  sie: string;
  part: string;
}

function weakVerb(base: string): VerbTable {
  const stem = base.replace(/e?n$/u, '');
  const needsE = /[dt]$/u.test(stem) || /(?:[^aeiouhlrmnäöü]|ch)[mn]$/u.test(stem);
  const link = needsE ? 'e' : '';
  const isHissing = /(?:s|ß|x|z)$/u.test(stem);
  return {
    ich: base.endsWith('eln') ? stem.slice(0, -2) + 'le' : stem + 'e',
    du: isHissing ? stem + 't' : stem + link + 'st',
    er: stem + link + 't',
    wir: base,
    ihr: stem + link + 't',
    sie: base,
    part: (NO_GE.test(base) ? '' : 'ge') + stem + link + 't',
  };
}

/** vergehen follows gehen: vergangen. bekommen follows kommen. The prefix takes the place of ge-. */
function strongVerb(base: string): GermanVerb {
  const known = DE_VERBS.get(base);
  if (known !== undefined) return known;
  const prefix = /^(?:be|emp|ent|er|ge|miss|ver|zer|über|unter)/u.exec(base)?.[0] ?? '';
  const simple = DE_VERBS.get(base.slice(prefix.length));
  if (prefix === '' || simple === undefined) return {};
  const forms = Object.entries(simple).map(([person, form]) => [person, prefix + (person === 'part' ? form.replace(/^ge/u, '') : form)]);
  return Object.fromEntries(forms);
}

/** gegeben has the prefix ge-, gewonnen has ge- from gewinnen. */
function participle(stem: string, form: string): string {
  const hasPrefix = form.startsWith('ge') && (!stem.startsWith('ge') || form.startsWith('geg'));
  return hasPrefix ? joinInk(inked('ge'), ink(stem, form.slice(2))) : ink(stem, form);
}

/** A German verb also names its helper (ich bin gegangen) and the part that goes to the end (auf). */
export interface GermanVerbForms {
  forms: Forms;
  aux: 'haben' | 'sein';
  sep?: string;
}

export function germanVerb(lemma: string): GermanVerbForms {
  const { base, split, isReflexive } = verbParts(lemma);
  const strong = strongVerb(base);
  const forms = { ...weakVerb(base), ...strong };
  const stem = base.replace(/e?n$/u, '');
  // sich die Zähne putzen, sich Sorgen machen: the noun is the object, so the person is in the dative.
  const isDative = /^(?:die )?\p{Lu}/u.test(split);
  const pronouns = isDative ? REFLEXIVE_DATIVE : REFLEXIVE;
  const show = (person: Person): string =>
    [ink(stem, forms[person]), isReflexive ? inked(pronouns[person]) : '', split === '' ? '' : inked(split)].filter((part) => part !== '').join(' ');
  const isOneWord = split !== '' && lemma.includes(split + base);
  const tail = participle(stem, forms.part);
  const part = split === '' ? tail : split + (isOneWord ? '' : ' ') + tail;
  const aux = DE_SEIN.has(lastWord(lemma).word) ? 'sein' : 'haben';
  const slots = { ...Object.fromEntries(PERSONS.map((person) => ['pres.' + person, show(person)])), part };
  return split === '' ? { forms: slots, aux } : { forms: slots, aux, sep: split };
}
