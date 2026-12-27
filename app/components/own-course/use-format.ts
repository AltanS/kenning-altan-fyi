/** Money, days and names of models as the language of the app writes them. Prices are US dollars, as the account is. */
import { useTranslation } from 'react-i18next';

export function formatUsd(usd: number, language: string): string {
  return new Intl.NumberFormat(language, { style: 'currency', currency: 'USD' }).format(usd);
}

export function useMoney(): (usd: number) => string {
  const { i18n } = useTranslation();
  return (usd) => formatUsd(usd, i18n.language);
}

export function useCount(): (count: number) => string {
  const { i18n } = useTranslation();
  return (count) => new Intl.NumberFormat(i18n.language).format(count);
}

/** "OpenRouter and Anthropic". */
export function useList(): (names: readonly string[]) => string {
  const { i18n } = useTranslation();
  return (names) => new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(names);
}

/** "25 January". English as the British write it, the day first. */
export function formatDay(day: Date, language: string): string {
  return new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : language, { day: 'numeric', month: 'long' }).format(day);
}

export function formatDuration(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
