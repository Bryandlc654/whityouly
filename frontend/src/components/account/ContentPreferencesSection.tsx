'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Icon from '@/components/wy/Icon';
import {
  listAuthorPreferences,
  removeAuthorPreference,
  type AuthorPreference,
} from '@/lib/contentPreferences';
import { useI18n } from '@/components/providers/I18nProvider';

const LABEL_KEYS = {
  MUTE: 'contentPrefs.kindMute',
  BLOCK: 'contentPrefs.kindBlock',
  LESS: 'contentPrefs.kindLess',
} as const;

export default function ContentPreferencesSection({
  emptyVariant = 'inline',
}: {
  emptyVariant?: 'inline' | 'card';
}) {
  const router = useRouter();
  const { t } = useI18n();
  const [items, setItems] = useState<AuthorPreference[]>([]);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = async () => {
    const result = await listAuthorPreferences();
    if (result.status === 'ok') {
      setItems(result.data);
      setError('');
    } else {
      setError(result.message);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  if (items.length === 0 && emptyVariant === 'card' && !error) {
    return (
      <section className="empty-state card">
        <span>
          <Icon name="users" />
        </span>
        <h2>{t('contentPrefs.emptyTitle')}</h2>
        <p>
          {t('contentPrefs.emptyCopy')}
        </p>
        <button className="secondary" type="button" onClick={() => router.push('/feed')}>
          {t('contentPrefs.backToFeed')}
        </button>
      </section>
    );
  }

  return (
    <div>
      <label className="field-label">{t('contentPrefs.label')}</label>
      <p className="muted small" style={{ marginTop: 0 }}>
        {t('contentPrefs.copy')}
      </p>
      {error ? (
        <p className="auth-error" role="alert">
          {error}{' '}
          <button className="text-link" type="button" onClick={() => void load()}>
            {t('common.retry')}
          </button>
        </p>
      ) : null}
      {items.length === 0 ? (
        <p className="hint">{t('contentPrefs.emptyInline')}</p>
      ) : (
        <div className="settings-list">
          {items.map((item) => (
            <div key={item.id} className="settings-row">
              <span>
                <Icon name={item.kind === 'BLOCK' ? 'lock' : item.kind === 'LESS' ? 'trend' : 'eye'} />
              </span>
              <span>
                <b>{item.authorName}</b>
                <small>{t(LABEL_KEYS[item.kind])}</small>
              </span>
              <span>
                <button
                  className="text-link"
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => {
                    setBusyId(item.id);
                    void removeAuthorPreference(item.id).then((result) => {
                      setBusyId(null);
                      if (result.status !== 'ok') {
                        setError(result.message);
                        return;
                      }
                      setItems((prev) => prev.filter((row) => row.id !== item.id));
                    });
                  }}
                >
                  {t('contentPrefs.remove')}
                </button>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
