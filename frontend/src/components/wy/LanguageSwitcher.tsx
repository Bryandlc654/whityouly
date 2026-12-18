'use client';

import Icon from './Icon';
import { useI18n } from '@/components/providers/I18nProvider';
import type { Language } from '@/lib/i18n/messages';

export default function LanguageSwitcher({
  compact = false,
  short = false,
}: {
  compact?: boolean;
  short?: boolean;
}) {
  const { language, setLanguage, t } = useI18n();
  const currentLabel = language === 'es' ? t('language.spanish') : t('language.english');

  return (
    <label className={`lang-switch${compact ? ' compact' : ''}${short ? ' short' : ' full'}`}>
      <span className="lang-icon" aria-hidden="true">
        <Icon name="globe" />
      </span>
      <span className={short ? 'lang-short' : 'lang-full'} aria-hidden="true">
        {short ? (language === 'es' ? 'ES' : 'EN') : currentLabel}
      </span>
      <span className="lang-chevron" aria-hidden="true">
        <Icon name="chevron" />
      </span>
      <select
        value={language}
        onChange={(event) => setLanguage(event.target.value as Language)}
        aria-label={t('language.label')}
        title={t('language.label')}
      >
        <option value="es">{t('language.spanish')}</option>
        <option value="en">{t('language.english')}</option>
      </select>
    </label>
  );
}
