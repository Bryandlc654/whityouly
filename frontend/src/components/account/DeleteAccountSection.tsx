'use client';

import { useState } from 'react';
import {
  cancelAccountDeletion,
  requestAccountDeletion,
  type Account,
} from '@/lib/account';
import Icon from '@/components/wy/Icon';
import { useI18n } from '@/components/providers/I18nProvider';
import { localeFor } from '@/lib/i18n/format';
import type { Language } from '@/lib/i18n/messages';

const CONFIRMATION_WORD = 'ELIMINAR';
const GRACE_DAYS = 30;

interface Props {
  account: Account;
  onReload: () => void | Promise<void>;
}

function formatDate(value: string | null, language: Language): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(localeFor(language), {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export default function DeleteAccountSection({ account, onReload }: Props) {
  const { t, language } = useI18n();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const deletion = account.deletion;
  const pending = Boolean(deletion) || account.status === 'DELETION_PENDING';
  const ready = password.length > 0 && confirmation.trim().toUpperCase() === CONFIRMATION_WORD;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;

    setBusy(true);
    setError('');
    setNotice('');

    const result = await requestAccountDeletion({
      currentPassword: password,
      confirmation,
    });

    setBusy(false);

    if (result.status !== 'ok') {
      setError(result.message);
      return;
    }

    setPassword('');
    setConfirmation('');
    setNotice(result.data.message);
    await onReload();
  }

  async function cancel() {
    if (busy) return;

    setBusy(true);
    setError('');
    setNotice('');

    const result = await cancelAccountDeletion();
    setBusy(false);

    if (result.status !== 'ok') {
      setError(result.message);
      return;
    }

    setNotice(result.data.message);
    await onReload();
  }

  if (pending) {
    return (
      <section aria-labelledby="baja-title" className="card pad stack">
        <div>
          <h2 id="baja-title" className="h-section" style={{ color: 'var(--red)' }}>
            {t('deleteAccount.pendingTitle')}
          </h2>
          <p className="hint" style={{ margin: 0 }}>
            {deletion
              ? t('deleteAccount.pendingDate', { date: formatDate(deletion.eligibleAt, language) })
              : t('deleteAccount.pendingNoDate')}
          </p>
        </div>

        {notice ? (
          <p className="auth-success" role="status" style={{ margin: 0 }}>
            {notice}
          </p>
        ) : null}

        {error ? (
          <p className="auth-error" role="alert" style={{ margin: 0 }}>
            {error}
          </p>
        ) : null}

        <div className="tip">
          <Icon name="shield" /> {t('deleteAccount.cancelTip')}
        </div>

        <div>
          <button className="primary" type="button" onClick={() => void cancel()} disabled={busy}>
            {busy ? t('deleteAccount.cancelling') : t('deleteAccount.cancelRequest')}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="baja-title" className="card pad stack">
      <div>
        <h2 id="baja-title" className="h-section" style={{ color: 'var(--red)' }}>
          {t('deleteAccount.title')}
        </h2>
        <p className="hint" style={{ margin: 0 }}>
          {t('deleteAccount.intro', { days: GRACE_DAYS })}
        </p>
      </div>

      <div className="tip">
        <Icon name="lock" /> {t('deleteAccount.dataTip')}
      </div>

      <div className="tip">
        <Icon name="book" /> {t('deleteAccount.downloadTip')}
      </div>

      {notice ? (
        <p className="auth-success" role="status" style={{ margin: 0 }}>
          {notice}
        </p>
      ) : null}

      {error ? (
        <p className="auth-error" role="alert" style={{ margin: 0 }}>
          {error}
        </p>
      ) : null}

      <form onSubmit={submit} className="stack">
        <label className="field-label" style={{ marginTop: 0 }}>
          {t('deleteAccount.password')}
          <input
            className="field"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>

        <label className="field-label" style={{ marginTop: 0 }}>
          {t('deleteAccount.confirmLabel', { word: CONFIRMATION_WORD })}
          <input
            className="field"
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            required
          />
        </label>

        <div>
          <button type="submit" className="btn-danger" disabled={!ready || busy}>
            {busy ? t('deleteAccount.requesting') : t('deleteAccount.request')}
          </button>
        </div>
      </form>
    </section>
  );
}
