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

  return (
    <label className={`lang-switch${compact ? ' compact' : ''}${short ? ' short' : ''}`}>
      {short ? (
        <span className="lang-short" aria-hidden="true">
          {language === 'es' ? 'ES' : 'EN'}
        </span>
      ) : (
        <Icon name="globe" />
      )}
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
