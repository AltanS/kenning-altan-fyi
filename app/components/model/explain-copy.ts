import i18n from '#app/i18n/i18n';
import { addAppCopy } from '#app/i18n/load-language';
import type { WishText } from '#app/lib/ai/tutor/course-wish';
import type { TutorDeps } from '#app/lib/ai/tutor/tutor';
import type { ExplainLang } from '#app/lib/lang';

/** The copy of the app, in the language that the learner reads explanations in. */
export interface ExplainCopy {
  /** The page holds the copy of its own language only. The explanations can be in the other one. */
  load: (lang: ExplainLang) => Promise<void>;
  wishText: (wish: WishText) => string;
  slotText: TutorDeps['slotText'];
}

export const explainCopy: ExplainCopy = {
  load: async (lang) => {
    if (!i18n.hasResourceBundle(lang, 'tutor')) await addAppCopy(lang);
  },
  wishText: ({ key, values, lang }) => i18n.getFixedT(lang)(key, values),
  // The person is a word of the learned language, "present, ich". Without it six forms of a verb have one name.
  slotText: ({ key, person }, lang) => [i18n.getFixedT(lang, 'word')(key), ...(person === undefined ? [] : [person])].join(', '),
};
