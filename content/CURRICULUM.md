# CURRICULUM: 12 units per language, A1 to early A2

48 units. Each unit has one pattern, one rule card and 24 or more items. The order is the teaching order.
Tag names in this file are final. The authors write `tags.json` from it before the first item.

## 1. How to read a unit

- **Needs**: units that must be open before this one. The last two digits are enough.
- **Pattern**: what the rule card teaches. Nothing else goes on the card.
- **Errors**: the two or three errors that learners really make, each with its tag. The first form is the error. Every item uses these errors as named wrong answers where they fit.
- **From English, German, Spanish, Turkish**: why speakers of that language struggle, or what helps them. This becomes the `contrast` note of the rule card.
- A tag has one home, the unit where it appears first. Later units use it again. Extra tags are allowed when the sample shows a need, for example `de.sep.false-split`.

The error notes come from contrasting the grammars and from teaching practice. They are not measured on our learners. After release, the tag counts on the learner's own device show which ones matter. We do not collect them.

## 2. Rules for the order

1. A unit needs only forms that earlier units taught. Words outside the pattern are taught as fixed words, for example `mi hermana` in Spanish unit 9.
2. A pattern that German, English, Spanish or Turkish speakers get wrong for opposite reasons is one unit, not two.
3. Units 1 to 4 must let a beginner say who they are, name things, and make and ask simple sentences.
4. The past comes in unit 10 to 12 everywhere. Beginners ask for it early, but it stands on the endings before it.

**Where this differs from F1.** F1 gives Turkish negation one unit at the end and teaches the three place endings long before the present tense. Here negation comes with each ending it belongs to (units 2, 3, 4, 11). The present comes before the dative, because "I am going to school" needs both. The dative is unit 5.

**Not in these 12 units**: German subordinate clauses with `weil` and `dass`, adjective endings, English comparatives and present perfect, Spanish imperfecto and subjuntivo, Turkish aorist (`severim` appears as a fixed word only) and relative forms.

## 3. Item types per pattern

| Pattern | Best types | Avoid |
|---|---|---|
| Ending or form | form, gap | translate as the first contact |
| Word order | order, choose with whole sentences, translate | form |
| Choice of a small word (article, preposition) | choose, gap | translate, because too many answers are right |
| Two forms with two meanings (ser and estar, -de and -e) | choose with a pair, where one word of the sentence changes the answer | sentences where both are right |
| Order with free places (Turkish, Spanish) | order with every right order in the key | |

## 4. German (de)

The thread is the frame of the sentence: the verb is second, and its partner closes the sentence (units 4, 7, 8, 12). Cases come in small steps: accusative (5), dative (10), both side by side (11).

### de.a1.01 Ich bin, du bist, ich heiße

- **Level** A1. **Needs** none. **Items** choose, gap, form (pres.*), translate.
- **Pattern** `sein`, `heißen`, `kommen aus` with all persons. `du` and `Sie`.
- **Errors**
  - `de.verb.sein-person`: `Ich ist müde.` for `Ich bin müde.` Also no verb at all: `Er Arzt.`
  - `de.pron.missing`: `Kommt aus Spanien.` for `Sie kommt aus Spanien.`
  - `de.be.have-age`: `Ich habe 30 Jahre.` for `Ich bin 30 Jahre alt.`
- **From** English: One word "you" becomes `du`, `ihr` and `Sie`. The scene must say who is spoken to.
- **From** Spanish: Drops the pronoun. Says age with "have". `ser` and `estar` are one verb here, which is a relief.
- **From** Turkish: "To be" is an ending, and in the third person often nothing. So the verb goes missing.

### de.a1.02 Ich wohne, du arbeitest, er spricht

- **Level** A1. **Needs** 01. **Items** form, gap, choose, translate.
- **Pattern** Present endings. Stem vowel change with `du` and `er`: `sprechen, spricht`, `fahren, fährt`.
- **Errors**
  - `de.verb.ending`: `du wohne` for `du wohnst`
  - `de.verb.stem-vowel`: `er sprecht` for `er spricht`
  - `de.verb.extra-sein`: `Ich bin arbeiten.` for `Ich arbeite.`
- **From** English: Only -s is known, so -st and -t are new. "I am working" produces `Ich bin arbeiten`.
- **From** Spanish: Endings feel normal. The vowel change is known from `dormir, duermo`, but it hits other persons.
- **From** Turkish: Endings feel normal. A vowel that changes inside the verb is new.

### de.a1.03 Der Tisch, die Lampe, das Buch

- **Level** A1. **Needs** 01. **Items** choose, gap, translate. No form items, gender is a fact and not a rule.
- **Pattern** Gender with the article. `ein, eine`. `er, sie, es` for things.
- **Errors**
  - `de.gender.article`: `die Tisch` for `der Tisch`
  - `de.article.missing`: `Das ist Tisch.` for `Das ist ein Tisch.`
  - `de.gender.thing-pronoun`: `Der Tisch ist neu. Es ist groß.` for `Er ist groß.`
- **From** English: No gender at all. Every thing becomes `es`.
- **From** Spanish: Two genders, and they often differ: `la mesa, der Tisch`. Pick such pairs on purpose.
- **From** Turkish: No gender and no word for "the". `bir` covers `ein` only. `o` is `er`, `sie` and `es`.

### de.a1.04 Heute gehe ich ins Kino. Wo wohnst du?

- **Level** A1. **Needs** 01, 02. **Items** order, choose (whole sentences), translate.
- **Pattern** The verb is second in a statement, first in a yes or no question.
- **Errors**
  - `de.order.v2`: `Heute ich gehe ins Kino.`
  - `de.order.question`: `Wo du wohnst?` for `Wo wohnst du?`
  - `de.order.verb-last`: `Ich heute ins Kino gehe.`
- **From** English: "Today I go" keeps the subject first. Questions with "do" lead to `Tust du ...`.
- **From** Spanish: Order is free, and a question can sound like a statement.
- **From** Turkish: The verb wants to be last.

### de.a1.05 Ich habe einen Bruder

- **Level** A1. **Needs** 02, 03. **Items** gap, choose, form (acc.sg with article), translate.
- **Pattern** `haben` and the accusative. Only the masculine changes: `den, einen`.
- **Errors**
  - `de.case.acc-article`: `Ich habe ein Bruder.` for `einen Bruder`
  - `de.case.acc-overuse`: `Das ist einen Tisch.` for `ein Tisch`
- **From** English: Case is only alive in he and him. Use that as the bridge.
- **From** Spanish: No case on articles. Personal "a" can lead to `Ich sehe zu Maria.`
- **From** Turkish: Knows an accusative ending, but only for a definite object. So `ein` stays unchanged. "I have" is `var`, not a verb.

### de.a1.06 Ich habe keine Zeit, ich komme nicht

- **Level** A1. **Needs** 04, 05. **Items** choose, gap, order, translate.
- **Pattern** `kein` before a noun without `der, die, das`. `nicht` for the rest.
- **Errors**
  - `de.neg.kein-nicht`: `Ich habe nicht Zeit.` for `keine Zeit`
  - `de.neg.position`: `Ich nicht komme.` for `Ich komme nicht.`
  - `de.neg.double`: `Ich trinke nicht nie Kaffee.` for `Ich trinke nie Kaffee.`
- **From** English: Looks for a helper like "don't".
- **From** Spanish: `no` stands before the verb, and double negation is correct there.
- **From** Turkish: Negation is an ending in the verb. `yok` and `değil` do not match `kein` and `nicht` one to one.

### de.a1.07 Ich muss heute arbeiten

- **Level** A1. **Needs** 04. **Items** order, gap, form (pres.*), translate.
- **Pattern** `können, müssen, möchten, wollen`. The second verb closes the sentence.
- **Errors**
  - `de.modal.infinitive-end`: `Ich muss arbeiten heute.`
  - `de.modal.zu`: `Ich kann zu schwimmen.`
  - `de.modal.ending`: `er kannt` for `er kann`
- **From** English: `ich will` is "I want", not the future.
- **From** Spanish: Both verbs want to stay together. "tener que" brings in `zu`.
- **From** Turkish: Ability and duty are endings. Last place for the verb is familiar and helps.

### de.a1.08 Ich stehe um sieben auf

- **Level** A1. **Needs** 04, 07. **Items** choose, gap, form, order, translate.
- **Pattern** Separable verbs. **Sample unit.**
- **Errors**
  - `de.sep.not-split`: `Ich aufstehe um sieben.`
  - `de.sep.part-early`: `Ich stehe auf um sieben.`
  - `de.sep.modal-split`: `Ich muss früh stehe auf.`
- **From** English: "get up" helps with the idea and hurts the position.
- **From** Spanish: No such verbs. The end of the sentence is easy to forget.
- **From** Turkish: Puts the whole verb last.

### de.a1.09 Mein Bruder, ihre Mutter

- **Level** A1. **Needs** 03, 05. **Items** gap, choose, form (poss.f.nom ...), translate.
- **Pattern** `mein, dein, sein, ihr, unser` with endings in nominative and accusative.
- **Errors**
  - `de.poss.owner`: `Maria sucht sein Hund.` for `ihren Hund`
  - `de.poss.ending`: `mein Mutter` for `meine Mutter`
- **From** English: Knows his and her. Forgets the ending.
- **From** Spanish: `su` is his, her, their and your. The owner must be visible in the gloss.
- **From** Turkish: `onun` is his and her. The noun carries the ending there.

### de.a1.10 Mit dem Bus, ich helfe dir

- **Level** A1. **Needs** 05, 09. **Items** gap, choose, form (dat.sg with article), translate.
- **Pattern** Dative after `mit, bei, von, zu, aus, nach, seit` and with `helfen, gefallen`.
- **Errors**
  - `de.case.dat-article`: `mit der Bus` for `mit dem Bus`
  - `de.case.dat-verb`: `Ich helfe dich.` for `dir`
  - `de.prep.nach-zu`: `Ich gehe nach Arzt.` for `zum Arzt`
- **From** English: One word "to", no dative.
- **From** Spanish: `le` and `lo` prepare `dir` and `dich`. `gustar` is the twin of `gefallen`.
- **From** Turkish: `yardım etmek` also takes the dative, which helps. The preposition before the noun is new.

### de.a1.11 Ich bin im Park, ich gehe in den Park

- **Level** A1. **Needs** 05, 10. **Items** choose (pairs with one verb changed), gap, translate.
- **Pattern** `in, auf, an`: where with dative, where to with accusative.
- **Errors**
  - `de.case.wo-wohin`: `Ich gehe in der Küche.` for `in die Küche`
  - `de.prep.in-auf-an`: `Das Bild hängt auf der Wand.` for `an der Wand`
- **From** English: "in" and "into" is a weak bridge. "on the wall" gives `auf`.
- **From** Spanish: `en` covers all three. `a` against `en` is the bridge to where and where to.
- **From** Turkish: -de against -e is exactly this contrast. Which preposition to take is the hard part.

### de.a1.12 Ich habe gekocht, ich bin gegangen

- **Level** A2. **Needs** 07, 08. **Items** gap, form (part), order, translate.
- **Pattern** Perfekt with `haben` or `sein`. The participle closes the sentence.
- **Errors**
  - `de.perf.haben-sein`: `Ich habe nach Hause gegangen.` for `bin`
  - `de.perf.participle`: `gegeht` for `gegangen`
  - `de.perf.position`: `Ich habe gekauft ein Auto.`
- **From** English: "I have cooked" looks equal, but German uses it with "yesterday".
- **From** Spanish: `he comido` is close, but always with haber and always together.
- **From** Turkish: One ending does it all. A helper verb is new.

## 5. English (en)

The thread is the helper verb: be (1), do (4), can (9), did (11), will (12). English endings are few, so the errors are missing small words.

### en.a1.01 I am, you are, she is

- **Level** A1. **Needs** none. **Items** choose, gap, form (pres.*), translate.
- **Pattern** `be` with all persons, statement, question and negative.
- **Errors**
  - `en.be.missing`: `She doctor.` for `She is a doctor.`
  - `en.be.have-age`: `I have 30 years.` for `I am 30.`
  - `en.pron.missing`: `Is my sister.` for `She is my sister.`
- **From** German: Easy. Trap: `Me is cold` from "mir ist kalt".
- **From** Spanish: Drops the pronoun. Age, hunger and cold go with "have".
- **From** Turkish: "To be" is an ending, and in the third person often nothing.

### en.a1.02 A car, an apple, the sun, two children

- **Level** A1. **Needs** 01. **Items** choose, gap, form (pl), translate.
- **Pattern** `a` or `an`, `the`, no article, plurals.
- **Errors**
  - `en.article.missing`: `She is teacher.` for `a teacher`
  - `en.article.extra`: `The life is hard.` for `Life is hard.`
  - `en.plural.form`: `two car`, `two childs`
- **From** German: Jobs have no article: `Sie ist Lehrerin.`
- **From** Spanish: Jobs have no article, general things have one: `la vida`.
- **From** Turkish: No "the". After a number the noun stays singular.

### en.a1.03 He works, she goes

- **Level** A1. **Needs** 01. **Items** gap, form (pres.*), order, translate.
- **Pattern** Present simple, -s in the third person. `always, often` before the verb.
- **Errors**
  - `en.verb.third-s`: `She work here.`
  - `en.verb.s-extra`: `They works here.`
  - `en.adv.position`: `I drink always coffee.`
- **From** German: The adverb follows the verb in German.
- **From** Spanish: -s is the ending for "you" in Spanish: `you works`.
- **From** Turkish: The third person has no ending in Turkish, so -s is dropped.

### en.a1.04 Do you ...? I don't ...

- **Level** A1. **Needs** 01, 03. **Items** choose, gap, form, order, translate.
- **Pattern** `do` and `does`. **Sample unit.**
- **Errors**
  - `en.do.missing`: `Where you live?`
  - `en.do.plain-verb`: `Does she works here?`
  - `en.do.agree`: `She don't work here.`
- **From** German: Turns the verb: `Live you here?`
- **From** Spanish: Asks with the voice, negates with one word: `I no work`.
- **From** Turkish: Looks for the signal after the verb.

### en.a1.05 There is a bank, there are two shops

- **Level** A1. **Needs** 01, 02. **Items** choose, gap, translate.
- **Pattern** `there is, there are`. `some` and `any`.
- **Errors**
  - `en.there.have`: `In my street it has a bank.`
  - `en.there.agree`: `There is two shops.`
  - `en.some-any`: `There isn't some milk.`
- **From** German: `It gives a bank` from "es gibt".
- **From** Spanish: `hay` has one form for one and many.
- **From** Turkish: `var` has one form and stands last.

### en.a1.06 His car, Anna's car, I have got

- **Level** A1. **Needs** 02, 03. **Items** choose, gap, translate.
- **Pattern** `my, your, his, her`. The 's. `have, has, have got`.
- **Errors**
  - `en.poss.his-her`: `Anna and his brother` for `her brother`
  - `en.poss.s`: `the car of Anna`, `Anna car` for `Anna's car`
  - `en.poss.pronoun-form`: `yours car` for `your car`
- **From** German: Writes the s without the apostrophe. A slip, not a miss.
- **From** Spanish: `su` hides the owner. No 's.
- **From** Turkish: `onun` is his and her. Marks owner and thing: `Ali's his car`.

### en.a1.07 I am working now, I work every day

- **Level** A1. **Needs** 03, 04. **Items** choose, gap, form (cont.*), translate.
- **Pattern** `be` + -ing for now, simple for habits.
- **Errors**
  - `en.tense.cont-for-habit`: `I am going to school every day.`
  - `en.tense.simple-for-now`: `I work now.`
  - `en.cont.missing-be`: `She working.`
- **From** German: No such form. Uses the simple form for all.
- **From** Spanish: `estoy trabajando` exists, but the simple form also covers now.
- **From** Turkish: -iyor covers both, so the continuous form is used too often.

### en.a1.08 On Monday, at seven, in the park

- **Level** A1. **Needs** 02. **Items** choose, gap. Few translate items.
- **Pattern** `in, on, at` for time and place.
- **Errors**
  - `en.prep.time`: `in Monday` for `on Monday`
  - `en.prep.place`: `in the bus stop` for `at the bus stop`
  - `en.prep.home`: `I go to home.` for `I go home.`
- **From** German: um, am, im match mostly. Trap: `on the evening`.
- **From** Spanish: `en` covers all three.
- **From** Turkish: -de covers all three.

### en.a1.09 I can swim, I want to go

- **Level** A1. **Needs** 04. **Items** choose, gap, order, translate.
- **Pattern** `can, must` without "to". `want to, would like to` with "to".
- **Errors**
  - `en.modal.to`: `I can to swim.`
  - `en.modal.s`: `She cans swim.`
  - `en.to.missing`: `I want go home.`
- **From** German: "muss nicht" is not "must not". Keep it out of the keys at A1.
- **From** Spanish: `quiero ir` has no small word, so "to" is dropped.
- **From** Turkish: Ability is an ending. -mek is the bridge to "to".

### en.a1.10 Yesterday I went home

- **Level** A1. **Needs** 03. **Items** gap, form (past), translate.
- **Pattern** Past simple, regular and the 25 most used irregular verbs. `was, were`.
- **Errors**
  - `en.past.regularised`: `I goed` for `I went`
  - `en.past.present-form`: `Yesterday I go home.`
  - `en.past.perfect-for-past`: `I have seen him yesterday.`
- **From** German: The spoken past is "ich habe gesehen". This is the main error.
- **From** Spanish: In Spain `he visto` for today. A weaker form of the same error.
- **From** Turkish: One past ending, a good match. Irregular forms are new.

### en.a1.11 Did you go? I didn't go

- **Level** A1. **Needs** 04, 10. **Items** choose, gap, order, translate.
- **Pattern** `did` in questions and negatives.
- **Errors**
  - `en.did.double-past`: `Did you went?`
  - `en.did.missing`: `You went home?`, `I not went.`
  - `en.did.with-be`: `Did you were tired?` for `Were you tired?`
- **From** German: Same turn as in unit 4: `Went you?`
- **From** Spanish: `I no went`.
- **From** Turkish: Negative and question are endings of the verb.

### en.a1.12 I am going to cook, I will help you

- **Level** A2. **Needs** 07, 09. **Items** choose, gap, translate.
- **Pattern** `going to` for plans, `will` for offers and quick decisions.
- **Errors**
  - `en.future.missing-be`: `I going to cook.`
  - `en.future.will-want`: `I will a coffee.` for `I want a coffee.`
  - `en.future.to-extra`: `I will to help you.`
- **From** German: `ich will` is "I want". The strongest false friend of the course.
- **From** Spanish: `voy a cocinar` matches going to.
- **From** Turkish: One future ending for both.

## 6. Spanish (es)

The thread is agreement: article and noun (2), adjective (3), verb and person (4), verb and thing (9), pronoun and thing (11).

### es.a1.01 Soy Ana, soy de Berlín

- **Level** A1. **Needs** none. **Items** choose, gap, form (pres.*), translate. The key makes the pronoun optional.
- **Pattern** `ser` with all persons: name, origin, job.
- **Errors**
  - `es.ser.person`: `Yo es Ana.`
  - `es.ser.article-job`: `Soy un profesor.` for `Soy profesor.`
  - `es.ser.missing`: `Él médico.` for `Él es médico.`
- **From** English: Puts an article before the job. Always says the pronoun.
- **From** German: Always says the pronoun. No article before the job, as in Spanish.
- **From** Turkish: "To be" is an ending. Leaving out the pronoun is familiar.

### es.a1.02 El libro, la mesa, los libros

- **Level** A1. **Needs** none. **Items** choose, gap, form (pl), translate.
- **Pattern** Gender, articles, plural.
- **Errors**
  - `es.gender.article`: `la libro`
  - `es.plural.ending`: `las flors` for `las flores`
  - `es.article.missing`: `Mesa es grande.`
- **From** English: No gender.
- **From** German: Genders clash: `der Tisch, la mesa`. Pick such pairs on purpose.
- **From** Turkish: No gender, no "the".

### es.a1.03 Una casa blanca

- **Level** A1. **Needs** 02. **Items** choose, gap, order, translate.
- **Pattern** The adjective follows the noun and agrees.
- **Errors**
  - `es.adj.agreement`: `la casa blanco`
  - `es.adj.position`: `la blanca casa` for `la casa blanca`
- **From** English: Adjective before the noun, never changes.
- **From** German: Before the noun. After `sein` it never changes: `Die Häuser sind weiß.`
- **From** Turkish: Before the noun, never changes.

### es.a1.04 Hablo, comes, vive

- **Level** A1. **Needs** 01. **Items** form, gap, choose, translate.
- **Pattern** Present of -ar, -er, -ir. `no` before the verb.
- **Errors**
  - `es.verb.ending`: `yo habla` for `hablo`
  - `es.verb.class`: `vivemos` for `vivimos`
  - `es.neg.position`: `Hablo no inglés.`
- **From** English: Six endings instead of one. "don't" has no match.
- **From** German: Endings are familiar. `nicht` after the verb is the trap.
- **From** Turkish: Endings are familiar. The negative word before the verb is new.

### es.a1.05 Es alta, está cansada

- **Level** A1. **Needs** 01, 03. **Items** choose, gap, translate. Only sentences where one verb is right.
- **Pattern** `ser` for what something is, `estar` for state and place.
- **Errors**
  - `es.ser-for-estar`: `Soy cansado.`, `Madrid es en España.`
  - `es.estar-for-ser`: `Está profesora.`
- **From** English: One verb "to be".
- **From** German: One verb `sein`. `sich befinden` helps with place.
- **From** Turkish: One ending. -de marks place and is a bridge to `estar`.

### es.a1.06 Hay un banco aquí

- **Level** A1. **Needs** 02, 05. **Items** choose, gap, translate.
- **Pattern** `hay` for new things, `está` for known things in a place.
- **Errors**
  - `es.hay-estar`: `Está un banco aquí.`
  - `es.hay.article`: `Hay el banco.` for `Hay un banco.`
  - `es.hay.number`: `Son dos bancos aquí.` for `Hay dos bancos.`
- **From** English: "there is, there are" has two forms, `hay` has one.
- **From** German: `es gibt` matches well, also with one form.
- **From** Turkish: `var` against -de matches well. `var` stands last.

### es.a1.07 Tengo hambre, tengo que trabajar

- **Level** A1. **Needs** 04. **Items** gap, choose, form (pres.*), translate.
- **Pattern** `tener` for age, hunger, cold. `tener que` for duty.
- **Errors**
  - `es.tener.ser-age`: `Soy 30 años.` for `Tengo 30 años.`
  - `es.tener.estar-hunger`: `Estoy hambre.`
  - `es.tener.que-missing`: `Tengo trabajar.`
- **From** English: Age and hunger go with "be".
- **From** German: `Ich habe Hunger` helps, `ich bin 30` hurts.
- **From** Turkish: Both are endings: `açım, 30 yaşındayım`.

### es.a1.08 Voy al cine, voy a comer

- **Level** A1. **Needs** 04. **Items** gap, choose, form (pres.*), translate.
- **Pattern** `ir a` for places and plans. `al, del`.
- **Errors**
  - `es.prep.al-del`: `Voy a el cine.`
  - `es.ir.a-missing`: `Voy comer.`
  - `es.prep.a-en`: `Voy en el cine.` for `al cine`
- **From** English: "going to" matches the plan.
- **From** German: Four prepositions become one. No future with "go".
- **From** Turkish: -e against -de is the same contrast as `a` and `en`.

### es.a1.09 Me gusta el café

- **Level** A1. **Needs** 02, 04. **Items** choose, gap, order, translate. No form items.
- **Pattern** `gustar`. **Sample unit.**
- **Errors**
  - `es.gustar.agree`: `Me gusta los gatos.`
  - `es.gustar.subject`: `Yo gusto el café.`
  - `es.gustar.a-missing`: `Ana le gusta el cine.`
- **From** English: The person rules the verb in "I like".
- **From** German: `mir gefällt` is the same pattern.
- **From** Turkish: `severim` names the person at the verb. `hoşuma gidiyor` is close.

### es.a1.10 Me levanto, duermo, quiero

- **Level** A1. **Needs** 04. **Items** form, gap, choose, translate.
- **Pattern** Reflexive verbs of the day. Stem change in the "boot" persons.
- **Errors**
  - `es.reflexive.missing`: `Levanto a las siete.` for `Me levanto`
  - `es.reflexive.pronoun`: `yo se levanto`
  - `es.verb.stem-change`: `yo dormo`, `nosotros duermemos`
- **From** English: "get up", "wash" have no small word.
- **From** German: `sich waschen` helps, but `aufstehen` has no `sich`. The vowel change hits other persons.
- **From** Turkish: The reflexive is a part of the verb.

### es.a1.11 Lo compro, veo a María

- **Level** A1. **Needs** 02, 08. **Items** choose, gap, order, translate. Both places are keys: `Lo quiero comprar. Quiero comprarlo.`.
- **Pattern** `lo, la, los, las` before the verb. `a` before a person as object.
- **Errors**
  - `es.clitic.position`: `Compro lo.` for `Lo compro.`
  - `es.clitic.gender`: `¿La mesa? Lo compro.`
  - `es.a-personal`: `Veo María.` for `Veo a María.`
- **From** English: The object follows the verb, and there is only "it".
- **From** German: The object follows the verb. Things already have a gender there.
- **From** Turkish: The object is often left out. The accusative on names is the bridge to the personal `a`.

### es.a1.12 Ayer hablé, ayer fui

- **Level** A2. **Needs** 04, 08. **Items** form, gap, translate. Always name the form without the accent as a wrong answer.
- **Pattern** Pretérito indefinido, regular verbs and `ser, ir, hacer, tener, estar`.
- **Errors**
  - `es.past.accent`: `hablo` for `habló`
  - `es.past.person`: `yo habló` for `hablé`
  - `es.past.perfect-for-past`: `Ayer he comido.` for `Ayer comí.`
- **From** English: Past simple matches well.
- **From** German: The spoken Perfekt leads to `he comido` with `ayer`.
- **From** Turkish: -di matches well. Accents that change the person are new.

## 7. Turkish (tr)

The thread is the ending: one new ending per unit, and every ending is an exercise in vowel harmony. Harmony comes first, because no other unit works without it. This course makes no AI claim. Its strength is exact endings, checked by code.

### tr.a1.01 Ev, evler, okul, okullar

- **Level** A1. **Needs** none. **Items** form (pl), choose, gap.
- **Pattern** Two-way vowel harmony with the plural -ler, -lar.
- **Errors**
  - `tr.harmony.two`: `kitapler` for `kitaplar`
  - `tr.plural.after-number`: `iki kitaplar` for `iki kitap`
  - `tr.plural.on-adjective`: `güzeller evler` for `güzel evler`
- **From** English: Vowels that follow each other are new. Teach the sound first.
- **From** German: Same. The letters ö and ü are known, ı is new.
- **From** Spanish: The sounds ı, ö and ü are new. The adjective carries no plural.

### tr.a1.02 Öğretmenim, yorgun değilim

- **Level** A1. **Needs** 01. **Items** form (be.*), gap, choose, translate.
- **Pattern** "To be" as an ending, four-way harmony. `değil`.
- **Errors**
  - `tr.be.person`: `Ben öğretmen.` for `Öğretmenim.`
  - `tr.harmony.four`: `doktorim` for `doktorum`
  - `tr.be.buffer`: `öğrenciim` for `öğrenciyim`
- **From** English: Looks for a word "am".
- **From** German: Looks for a word `bin`.
- **From** Spanish: Leaving out the pronoun is familiar. `ser` and `estar` are one ending.

### tr.a1.03 Geliyorum, gelmiyorum

- **Level** A1. **Needs** 01, 02. **Items** form (yor.*, neg.yor.*), gap, order, translate.
- **Pattern** Present -iyor with persons. Negative -miyor. The verb is last.
- **Errors**
  - `tr.yor.vowel`: `bekleiyor` for `bekliyor`
  - `tr.yor.person`: `Ben geliyor.` for `Geliyorum.`
  - `tr.order.verb-last`: `Ben içiyorum çay.`
- **From** English: Verb in the middle.
- **From** German: Verb second.
- **From** Spanish: Verb in the middle. Endings for persons are familiar.

### tr.a1.04 Evdeyim, evde bir kedi var

- **Level** A1. **Needs** 01, 02. **Items** form (loc.sg), gap, choose, translate.
- **Pattern** Place with -de, -da, -te, -ta. `var` and `yok`.
- **Errors**
  - `tr.loc.consonant`: `parkda` for `parkta`
  - `tr.case.missing-loc`: `Ben evim.` for `Evdeyim.`
  - `tr.var.yok`: `Kedi var değil.` for `Kedi yok.`
- **From** English: "in", "on" and "at" become one ending.
- **From** German: `in, auf, an` become one ending.
- **From** Spanish: `en` is one word too. `hay` matches `var`, but `var` stands last.

### tr.a1.05 Okula, eve, Ankara'ya

- **Level** A1. **Needs** 03, 04. **Items** choose, gap, form, order, translate.
- **Pattern** Dative. **Sample unit.**
- **Errors**
  - `tr.case.loc-for-dat`: `okulda gidiyorum`
  - `tr.case.missing-dat`: `okul gidiyorum`
  - `tr.buffer.y`: `arabaa` for `arabaya`
- **From** English: "home" has no "to", `eve` needs the ending.
- **From** German: `nach, zu, in, auf` become one ending. `ansehen` takes the dative in Turkish.
- **From** Spanish: `a` before the noun becomes an ending after it.

### tr.a1.06 Evden geliyorum

- **Level** A1. **Needs** 05. **Items** choose (three cases side by side), form (abl.sg), gap, translate.
- **Pattern** Ablative -den, -dan, -ten, -tan. From where, and with `korkmak, hoşlanmak`.
- **Errors**
  - `tr.case.loc-for-abl`: `Evde geliyorum.` for `Evden`
  - `tr.case.dat-abl-mix`: `Okula geliyorum` when the meaning is "from school"
  - `tr.loc.consonant` (home: tr.a1.04): `parkdan` for `parktan`
- **From** English: "afraid of" and "from" are one ending.
- **From** German: `aus` and `von` become one ending. `Angst vor` is the ablative.
- **From** Spanish: `de` matches well.

### tr.a1.07 Geliyor musun? Nerede oturuyorsun?

- **Level** A1. **Needs** 02, 03. **Items** choose, order, form (question.*), translate.
- **Pattern** The question particle `mi, mı, mu, mü`, written apart. Question words.
- **Errors**
  - `tr.question.joined`: `Geliyormusun?` for `Geliyor musun?`
  - `tr.question.person-order`: `Geliyorsun mu?`
  - `tr.question.with-question-word`: `Nerede oturuyor musun?`
- **From** English: Looks for "do" at the start.
- **From** German: Turns the verb to the front.
- **From** Spanish: Asks with the voice alone and forgets the particle.

### tr.a1.08 Kitabı okuyorum

- **Level** A1. **Needs** 03, 05. **Items** choose, form (acc.sg), gap, translate. Avoid `bir kitabı`, it is correct with a special meaning.
- **Pattern** The definite object takes -i, -ı, -u, -ü. Soft consonants: `kitap, kitabı`.
- **Errors**
  - `tr.acc.missing-definite`: `Kitap okuyorum.` when it is "the book"
  - `tr.acc.on-indefinite`: `Her sabah çayı içiyorum.` for `çay içiyorum`
  - `tr.soft.consonant`: `kitapı` for `kitabı`
- **From** English: "the" is the bridge, but only for objects.
- **From** German: `den` is the bridge. The ending marks "definite", not only the case.
- **From** Spanish: Personal `a` marks people, -i marks everything definite.

### tr.a1.09 Evim, araban var mı?

- **Level** A1. **Needs** 04, 07. **Items** form (poss.*), gap, choose, translate.
- **Pattern** Possessive endings. "I have" is `-im var`.
- **Errors**
  - `tr.poss.missing`: `benim araba` for `arabam`
  - `tr.poss.buffer`: `arabaı` for `arabası`
  - `tr.have.var`: `Ben araba var.` for `Arabam var.`
- **From** English: Looks for a verb "have".
- **From** German: Looks for a verb `haben`.
- **From** Spanish: Looks for a verb `tener`. `mi, tu, su` stand before the noun.

### tr.a1.10 Ali'nin arabası

- **Level** A1. **Needs** 09. **Items** form (gen.sg), order, gap, translate.
- **Pattern** Owner with -in, thing with -i. Both ends are marked.
- **Errors**
  - `tr.gen.missing`: `Ali arabası` for `Ali'nin arabası`
  - `tr.gen.poss-missing`: `Ali'nin araba`
  - `tr.gen.order`: `arabası Ali'nin`
- **From** English: Ali's car matches the order. The second ending is new.
- **From** German: `das Auto von Ali` has the other order.
- **From** Spanish: `el coche de Ali` has the other order.

### tr.a1.11 Dün geldim, gelmedim

- **Level** A2. **Needs** 03, 05. **Items** form (past.*, neg.past.*), gap, translate.
- **Pattern** Past -di, eight forms. Negative -medi.
- **Errors**
  - `tr.past.consonant`: `gitdim` for `gittim`
  - `tr.past.person`: `biz geldiz` for `geldik`
  - `tr.harmony.four` (home: tr.a1.02): `gördım` for `gördüm`
- **From** English: Regular throughout. No "did".
- **From** German: One word instead of two.
- **From** Spanish: Matches `hablé, habló` well.

### tr.a1.12 Gitmek istiyorum

- **Level** A2. **Needs** 05, 08. **Items** order, gap, form (inf), translate.
- **Pattern** -mek, -mak with `istemek`. The object inside keeps its case.
- **Errors**
  - `tr.want.infinitive`: `Gidiyorum istiyorum.` for `Gitmek istiyorum.`
  - `tr.want.order`: `İstiyorum gitmek.`
  - `tr.case.missing-dat` (home: tr.a1.05): `Okul gitmek istiyorum.`
- **From** English: "to" becomes the ending -mek.
- **From** German: `will gehen` has the last verb in the other place.
- **From** Spanish: `quiero ir` in reverse order.

## 8. What a source language changes in the app

The course is the same for every learner. Three things follow the learner's language:

1. **The gloss** of an item, shown in the learner's language.
2. **The contrast note** on the rule card. Its text is in English or German, like the rest of the card.
3. **The error that comes first.** When the engine picks among items of equal rank, it takes one whose named wrong answers include a typical error of that source language. This is a later refinement and is not in the reference planner.

A Turkish or Spanish speaker reads the explanations in English or German. That is a real limit of this round. The item glosses are in Turkish and Spanish, so the practice itself works.

## 9. After unit 12

Review goes on. A skill returns at most every 60 days with new sentences. The learner's own words and the topics of the word list bring new material. The app says so plainly: "This was the last unit. Your words go on."
