import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { ExplainLang, Lang } from '#app/lib/lang';
import { explainLangOf } from '#app/lib/page/app-lang';
import { usePageServices } from '#app/lib/page/services';
import type { CoursePack } from '#app/lib/tutor/types';

/** The course of a language, null until it is read and when it is not on this device. */
export function useCourse(lang: Lang): CoursePack | null {
  const { course } = usePageServices();
  const [pack, setPack] = useState<CoursePack | null>(null);
  useEffect(() => {
    let isCurrent = true;
    const read = async (): Promise<void> => {
      const found = await course(lang).catch(() => null);
      if (isCurrent) setPack(found);
    };
    void read();
    return () => {
      isCurrent = false;
    };
  }, [course, lang]);
  return pack?.lang === lang ? pack : null;
}

/** Rule titles are written in the languages of the interface. */
export function useExplainLang(): ExplainLang {
  const { i18n } = useTranslation();
  return explainLangOf(i18n.language);
}

export function useUnitTitle(lang: Lang, unitId: string): string | null {
  const pack = useCourse(lang);
  const explain = useExplainLang();
  return pack?.units.find((unit) => unit.id === unitId)?.title[explain] ?? null;
}
