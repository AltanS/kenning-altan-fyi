/** What is in a content tree, per language. */
import { LANGS } from '#app/lib/lang';
import type { Corpus } from './load';

export function formatList(corpus: Corpus): string[] {
  const concepts = corpus.concepts.reduce((total, list) => total + list.value.length, 0);
  const perLang = LANGS.flatMap((lang) => {
    const units = corpus.units.map((loaded) => loaded.value).filter((unit) => unit.lang === lang).toSorted((a, b) => a.order - b.order);
    const scenes = corpus.scenes.filter((loaded) => loaded.value.lang === lang).length;
    const sentences = corpus.sentences.reduce((total, file) => total + file.value.filter((row) => row.lang === lang).length, 0);
    const head = `${lang}: ${units.length} units, ${scenes} scenes, ${sentences} bank sentences, ${corpus.tags.get(lang)?.length ?? 0} tags`;
    return [head].concat(units.map((unit) => `  ${unit.id}  ${unit.items.length} items  [${unit.checks.join(', ')}]  ${unit.title.en}`));
  });
  return [...perLang, `word list: ${concepts} concepts`];
}
