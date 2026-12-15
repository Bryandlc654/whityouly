'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import { savePreferences, type Account, type AccountPreferences } from '@/lib/account';
import Icon from '@/components/wy/Icon';
import { COUNTRIES, LANGUAGES } from '@/lib/locales';
import { useI18n } from '@/components/providers/I18nProvider';
import {
  normalizePalette,
  normalizeTheme,
  useTheme,
  type Palette,
  type Theme,
} from '@/components/providers/ThemeProvider';
import { PALETTE_OPTIONS } from '@/lib/appearance';
import { SUPPORTED_LANGUAGES, type Language } from '@/lib/i18n/messages';
import { regionName } from '@/lib/i18n/format';

interface Props {
  account: Account;
  onSaved: (account: Account) => void;
}

const READING_SIZES: { value: AccountPreferences['readingSize']; labelKey: string }[] = [
  { value: 'NORMAL', labelKey: 'reading.normal' },
  { value: 'LARGE', labelKey: 'reading.large' },
  { value: 'LARGER', labelKey: 'reading.larger' },
];

const THEMES: { value: Theme; labelKey: string; icon: 'sun' | 'moon' | 'settings' }[] = [
  { value: 'light', labelKey: 'prefs.themeLight', icon: 'sun' },
  { value: 'dark', labelKey: 'prefs.themeDark', icon: 'moon' },
  { value: 'system', labelKey: 'prefs.themeSystem', icon: 'settings' },
];

export default function PreferencesSection({ account, onSaved }: Props) {
  const { t, language, setLanguage } = useI18n();
  const { theme: activeTheme, setTheme, palette: activePalette, setPalette } = useTheme();
  const [preferences, setPreferences] = useState<AccountPreferences>({
    ...account.preferences,
    theme: activeTheme,
    palette: normalizePalette(account.preferences.palette ?? activePalette),
  });
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const languageOptions = LANGUAGES.filter((item) =>
    (SUPPORTED_LANGUAGES as readonly string[]).includes(item.code),
  );

  // El botón de la cabecera guarda el tema en la cuenta; si esta pantalla está
  // abierta, mantiene el selector sincronizado con esa preferencia.
  useEffect(() => {
    const onThemePreference = (event: Event) => {
      const next = normalizeTheme((event as CustomEvent<string>).detail);
      setPreferences((prev) => ({ ...prev, theme: next }));
      onSaved({ ...account, preferences: { ...account.preferences, theme: next } });
    };
    window.addEventListener('withyouly:theme-preference', onThemePreference);
    return () => window.removeEventListener('withyouly:theme-preference', onThemePreference);
  }, [account, onSaved]);

  const dirty =
    preferences.theme !== account.preferences.theme ||
    preferences.palette !== normalizePalette(account.preferences.palette) ||
    preferences.pushNotifications !== account.preferences.pushNotifications ||
    preferences.emailNotifications !== account.preferences.emailNotifications ||
    preferences.notificationsEnabled !== account.preferences.notificationsEnabled ||
    preferences.readingSize !== account.preferences.readingSize ||
    preferences.language !== account.preferences.language ||
    preferences.countryCode !== account.preferences.countryCode;

  async function save() {
    setSaving(true);
    setStatus(null);

    const result = await savePreferences({
      theme: preferences.theme,
      palette: preferences.palette,
      pushNotifications: preferences.pushNotifications,
      emailNotifications: preferences.emailNotifications,
      notificationsEnabled: preferences.notificationsEnabled,
      readingSize: preferences.readingSize,
      language: preferences.language,
      countryCode: preferences.countryCode,
    });

    setSaving(false);

    if (result.status === 'ok') {
      onSaved({ ...account, preferences: { ...preferences, ...result.data } });
      // El tema guardado se aplica al confirmar el servidor; si el usuario ya lo
      // había previsualizado, esto lo deja consistente.
      setTheme(normalizeTheme(result.data.theme ?? preferences.theme));
      setPalette(normalizePalette(result.data.palette ?? preferences.palette));
      if (preferences.language === 'es' || preferences.language === 'en') {
        setLanguage(preferences.language as Language);
      }
      window.dispatchEvent(
        new CustomEvent('withyouly:reading-size', {
          detail: result.data.readingSize ?? preferences.readingSize,
        }),
      );
      setStatus({ kind: 'ok', text: t('prefs.saved') });
      return;
    }

    // Se restauran los valores del servidor: si el guardado falló, la pantalla
    // no debe seguir mostrando unos cambios que no existen.
    setPreferences(account.preferences);
    setTheme(normalizeTheme(account.preferences.theme));
    setPalette(normalizePalette(account.preferences.palette));
    setStatus({ kind: 'error', text: result.message });
  }

  return (
    <section aria-labelledby="preferencias-title" className="card pad stack">
      <div>
        <h2 id="preferencias-title" className="h-section">
          {t('prefs.title')}
        </h2>

        <label className="field-label">{t('prefs.appearance')}</label>
        <p className="hint" style={{ margin: '0 0 8px' }}>
          {t('prefs.appearanceHint')}
        </p>
      </div>

      <div>
        <label className="field-label">{t('prefs.theme')}</label>
        <p className="hint" style={{ margin: '0 0 8px' }}>
          {t('prefs.themeHint')}
        </p>
        <div className="segmented theme-choice-grid" role="group" aria-label={t('prefs.theme')}>
          {THEMES.map((option) => {
            const active = normalizeTheme(preferences.theme) === option.value;
            return (
              <button
                key={option.value}
                type="button"
                className={`choice-card${active ? ' active' : ''}`}
                aria-pressed={active}
                onClick={() => {
                  // Se aplica al instante para previsualizar; el guardado de la
                  // cuenta confirma o revierte.
                  setPreferences((prev) => ({ ...prev, theme: option.value }));
                  setTheme(option.value);
                }}
              >
                <span className="choice-radio" aria-hidden="true" />
                <Icon name={option.icon} />
                <span>{t(option.labelKey)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <label className="field-label">{t('prefs.palette')}</label>
        <p className="hint" style={{ margin: '0 0 8px' }}>
          {t('prefs.paletteHint')}
        </p>
        <div className="palette-grid" role="group" aria-label={t('prefs.palette')}>
          {PALETTE_OPTIONS.map((option) => {
            const active = normalizePalette(preferences.palette) === option.value;
            return (
              <button
                key={option.value}
                type="button"
                className={`palette-option${active ? ' active' : ''}`}
                aria-pressed={active}
                onClick={() => {
                  setPreferences((prev) => ({ ...prev, palette: option.value as Palette }));
                  setPalette(option.value);
                }}
                style={
                  {
                    '--swatch-a': option.swatchA,
                    '--swatch-b': option.swatchB,
                  } as CSSProperties
                }
              >
                <span className="palette-swatch" aria-hidden="true" />
                <span>{t(option.labelKey)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <label className="field-label" htmlFor="preferenceLanguage">{t('prefs.language')}</label>
        <p className="hint" style={{ margin: '0 0 8px' }}>
          {t('prefs.languageHint')}
        </p>
        <select
          id="preferenceLanguage"
          value={preferences.language}
          onChange={(event) => {
            const next = event.target.value;
            setPreferences((prev) => ({ ...prev, language: next }));
            if (next === 'es' || next === 'en') setLanguage(next as Language);
          }}
          style={{ width: '100%', minHeight: 44, padding: '9px 11px', border: '1px solid var(--line)', borderRadius: 11, background: 'var(--input-bg)', color: 'var(--ink)' }}
        >
          {languageOptions.map((item) => (
            <option key={item.code} value={item.code}>{item.label}</option>
          ))}
        </select>
      </div>

      <div>
        <label className="field-label" htmlFor="preferenceCountry">{t('prefs.country')}</label>
        <p className="hint" style={{ margin: '0 0 8px' }}>
          {t('prefs.countryHint')}
        </p>
        <select
          id="preferenceCountry"
          value={preferences.countryCode ?? ''}
          onChange={(event) => setPreferences((prev) => ({ ...prev, countryCode: event.target.value || null }))}
          style={{ width: '100%', minHeight: 44, padding: '9px 11px', border: '1px solid var(--line)', borderRadius: 11, background: 'var(--input-bg)', color: 'var(--ink)' }}
        >
          <option value="">{t('prefs.noCountry')}</option>
          {COUNTRIES.map((country) => (
            <option key={country.code} value={country.code}>
              {regionName(language, country.code, country.label)}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="field-label">{t('prefs.reading')}</label>
        <p className="hint" style={{ margin: '0 0 8px' }}>
          {t('prefs.readingHint')}
        </p>
        <div className="segmented">
          {READING_SIZES.map((option) => (
            <button
              key={option.value}
              type="button"
              className={preferences.readingSize === option.value ? 'active' : undefined}
              aria-pressed={preferences.readingSize === option.value}
              onClick={() =>
                setPreferences((prev) => ({ ...prev, readingSize: option.value }))
              }
            >
              {t(option.labelKey)}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="field-label">{t('prefs.notifications')}</label>
        <div className="settings-list">
          <label className="settings-row">
            <span>
              <Icon name="bell" />
            </span>
            <span>
              <b>{t('prefs.inApp')}</b>
              <small>{t('prefs.inAppHint')}</small>
            </span>
            <span>
              <input
                type="checkbox"
                checked={preferences.notificationsEnabled}
                onChange={(event) =>
                  setPreferences((prev) => ({
                    ...prev,
                    notificationsEnabled: event.target.checked,
                  }))
                }
              />
            </span>
          </label>

          <label className="settings-row">
            <span>
              <Icon name="mail" />
            </span>
            <span>
              <b>
                {t('prefs.email')} <span className="tag">{t('prefs.comingSoon')}</span>
              </b>
              <small>{t('prefs.emailHint')}</small>
            </span>
            <span>
              <input
                type="checkbox"
                checked={preferences.emailNotifications}
                disabled
                title={t('prefs.availableSoon')}
                onChange={(event) =>
                  setPreferences((prev) => ({ ...prev, emailNotifications: event.target.checked }))
                }
              />
            </span>
          </label>

          <label className="settings-row">
            <span>
              <Icon name="bell" />
            </span>
            <span>
              <b>
                {t('prefs.push')} <span className="tag">{t('prefs.comingSoon')}</span>
              </b>
              <small>{t('prefs.pushHint')}</small>
            </span>
            <span>
              <input
                type="checkbox"
                checked={preferences.pushNotifications}
                disabled
                title={t('prefs.availableSoon')}
                onChange={(event) =>
                  setPreferences((prev) => ({ ...prev, pushNotifications: event.target.checked }))
                }
              />
            </span>
          </label>
        </div>
      </div>

      {status ? (
        <p
          role="status"
          className={status.kind === 'ok' ? 'auth-success' : 'auth-error'}
          style={{ margin: 0 }}
        >
          {status.text}
        </p>
      ) : null}

      <div>
        <button type="button" className="primary" onClick={() => void save()} disabled={!dirty || saving}>
          {saving ? t('prefs.saving') : t('common.saveChanges')}
        </button>
      </div>
    </section>
  );
}
