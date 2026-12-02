'use client';

import { useState } from 'react';
import { saveCharacterPrivacy } from '@/lib/characters';
import type { PrivacySettings } from '@/components/feed/types';
import Icon from '@/components/wy/Icon';
import { useI18n } from '@/components/providers/I18nProvider';
import ContentPreferencesSection from './ContentPreferencesSection';

interface Props {
  settings?: PrivacySettings | null;
  onSaved: (settings: PrivacySettings) => void;
}

const DEFAULTS: PrivacySettings = {
  profileVisibility: 'PUBLIC',
  showAvatar: true,
  showBio: true,
  showFollowing: false,
};

const VISIBILITIES: { value: PrivacySettings['profileVisibility']; labelKey: string; hintKey: string }[] = [
  { value: 'PUBLIC', labelKey: 'common.public', hintKey: 'privacy.visibilityPublicHint' },
  { value: 'PRIVATE', labelKey: 'common.private', hintKey: 'privacy.visibilityPrivateHint' },
];

export default function PrivacySection({ settings, onSaved }: Props) {
  const { t } = useI18n();
  const initial = { ...DEFAULTS, ...(settings ?? {}) };
  const [values, setValues] = useState<PrivacySettings>(initial);
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const dirty =
    values.profileVisibility !== initial.profileVisibility ||
    values.showAvatar !== initial.showAvatar ||
    values.showBio !== initial.showBio ||
    values.showFollowing !== initial.showFollowing;

  async function save() {
    setSaving(true);
    setStatus(null);

    const result = await saveCharacterPrivacy(values);
    setSaving(false);

    if (result.status === 'ok') {
      setValues(result.data);
      onSaved(result.data);
      setStatus({ kind: 'ok', text: t('privacy.saved') });
      return;
    }

    setValues(initial);
    setStatus({ kind: 'error', text: result.message });
  }

  return (
    <section aria-labelledby="privacidad-title" className="card pad stack">
      <div>
        <h2 id="privacidad-title" className="h-section">
          {t('privacy.title')}
        </h2>
        <p className="muted small" style={{ marginTop: 4 }}>
          {t('privacy.intro')}
        </p>
      </div>

      <div>
        <label className="field-label">{t('privacy.visibility')}</label>
        <div className="segmented">
          {VISIBILITIES.map((option) => (
            <button
              key={option.value}
              type="button"
              className={values.profileVisibility === option.value ? 'active' : undefined}
              aria-pressed={values.profileVisibility === option.value}
              onClick={() => setValues((prev) => ({ ...prev, profileVisibility: option.value }))}
            >
              {t(option.labelKey)}
            </button>
          ))}
        </div>
        <p className="muted small" style={{ marginTop: 6 }}>
          {t(VISIBILITIES.find((option) => option.value === values.profileVisibility)?.hintKey ?? 'privacy.visibilityPublicHint')}
        </p>
      </div>

      <div>
        <label className="field-label">{t('privacy.whatYouShow')}</label>
        <div className="settings-list">
          <label className="settings-row">
            <span>
              <Icon name="user" />
            </span>
            <span>
              <b>{t('privacy.showAvatar')}</b>
              <small>{t('privacy.showAvatarHint')}</small>
            </span>
            <span>
              <input
                type="checkbox"
                checked={values.showAvatar}
                onChange={(event) =>
                  setValues((prev) => ({ ...prev, showAvatar: event.target.checked }))
                }
              />
            </span>
          </label>

          <label className="settings-row">
            <span>
              <Icon name="book" />
            </span>
            <span>
              <b>{t('privacy.showBio')}</b>
              <small>{t('privacy.showBioHint')}</small>
            </span>
            <span>
              <input
                type="checkbox"
                checked={values.showBio}
                onChange={(event) =>
                  setValues((prev) => ({ ...prev, showBio: event.target.checked }))
                }
              />
            </span>
          </label>

          <label className="settings-row">
            <span>
              <Icon name="users" />
            </span>
            <span>
              <b>{t('privacy.showFollowing')}</b>
              <small>{t('privacy.showFollowingHint')}</small>
            </span>
            <span>
              <input
                type="checkbox"
                checked={values.showFollowing}
                onChange={(event) =>
                  setValues((prev) => ({ ...prev, showFollowing: event.target.checked }))
                }
              />
            </span>
          </label>
        </div>
      </div>

      <ContentPreferencesSection />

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
          {saving ? t('privacy.saving') : t('common.saveChanges')}
        </button>
      </div>
    </section>
  );
}
