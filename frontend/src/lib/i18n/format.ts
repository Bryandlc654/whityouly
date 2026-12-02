import type { Language } from './messages';

/** Locale BCP 47 para fechas y números según el idioma de la interfaz. */
export function localeFor(language: Language): string {
  return language === 'en' ? 'en-US' : 'es-ES';
}

/** Nombre de un país en el idioma activo; si no se puede resolver, usa el fallback. */
export function regionName(language: Language, code: string, fallback: string): string {
  if (!code) return fallback;
  try {
    return new Intl.DisplayNames([localeFor(language)], { type: 'region' }).of(code) ?? fallback;
  } catch {
    return fallback;
  }
}

type Translate = (key: string, vars?: Record<string, string | number>) => string;

/**
 * Tiempo relativo traducido ("Hace 5 minutos" / "5 minutes ago").
 * Acepta Date, ISO o timestamp. Si la fecha es futura o inválida, usa "ahora".
 */
export function timeAgo(t: Translate, value: string | number | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  const diff = Date.now() - date.getTime();
  if (!Number.isFinite(diff) || diff < 60_000) return t('time.now');

  const minutes = Math.floor(diff / 60_000);
  if (minutes < 60) return t(minutes === 1 ? 'time.minuteAgo' : 'time.minutesAgo', { count: minutes });

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t(hours === 1 ? 'time.hourAgo' : 'time.hoursAgo', { count: hours });

  const days = Math.floor(hours / 24);
  if (days < 7) return t(days === 1 ? 'time.dayAgo' : 'time.daysAgo', { count: days });

  const weeks = Math.floor(days / 7);
  if (weeks < 5) return t(weeks === 1 ? 'time.weekAgo' : 'time.weeksAgo', { count: weeks });

  const months = Math.floor(days / 30);
  if (months < 12) return t(months === 1 ? 'time.monthAgo' : 'time.monthsAgo', { count: months });

  const years = Math.floor(days / 365);
  return t(years === 1 ? 'time.yearAgo' : 'time.yearsAgo', { count: years });
}
