'use client';

import { useCallback, useEffect, useState } from 'react';
import Icon from '@/components/wy/Icon';
import {
  listSessions,
  revokeOtherSessions,
  revokeSession,
  type AuthSession,
} from '@/lib/sessions';
import { useI18n } from '@/components/providers/I18nProvider';
import { localeFor } from '@/lib/i18n/format';
import type { Language } from '@/lib/i18n/messages';

function formatDate(value: string, language: Language): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(localeFor(language), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

/**
 * El servidor guarda el user-agent completo. Para la lista de dispositivos basta
 * con una etiqueta corta y reconocible.
 */
function formatDevice(value: string | null | undefined, unknown: string): string {
  if (!value) return unknown;

  const browser = /Edg\//.test(value)
    ? 'Edge'
    : /OPR\/|Opera/.test(value)
      ? 'Opera'
      : /Chrome\//.test(value)
        ? 'Chrome'
        : /Firefox\//.test(value)
          ? 'Firefox'
          : /Safari\//.test(value)
            ? 'Safari'
            : null;

  const system = /Android/.test(value)
    ? 'Android'
    : /iPhone|iPad|iPod/.test(value)
      ? 'iOS'
      : /Windows/.test(value)
        ? 'Windows'
        : /Mac OS X|Macintosh/.test(value)
          ? 'macOS'
          : /Linux/.test(value)
            ? 'Linux'
            : null;

  if (browser && system) return `${browser} · ${system}`;
  return browser ?? system ?? unknown;
}

export default function SessionsSection() {
  const { t, language } = useI18n();
  const [sessions, setSessions] = useState<AuthSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyAll, setBusyAll] = useState(false);
  const [confirmingCloseOthers, setConfirmingCloseOthers] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const result = await listSessions();
    setLoading(false);

    if (result.status === 'ok') {
      setSessions(result.data);
      setError('');
      return;
    }

    setError(result.message);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const closeOne = async (session: AuthSession) => {
    if (busyId || busyAll) return;

    setBusyId(session.id);
    setError('');
    setNotice('');

    const result = await revokeSession(session.id);
    setBusyId(null);

    if (result.status !== 'ok') {
      setError(result.message);
      return;
    }

    setNotice(t('sessions.closed'));
    await load();
  };

  const closeOthers = async () => {
    if (busyAll || busyId) return;

    setConfirmingCloseOthers(false);
    setBusyAll(true);
    setError('');
    setNotice('');

    const result = await revokeOtherSessions();
    setBusyAll(false);

    if (result.status !== 'ok') {
      setError(result.message);
      return;
    }

    setNotice(
      result.data.revokedCount > 0
        ? result.data.revokedCount === 1
          ? t('sessions.closedOthersOne', { count: result.data.revokedCount })
          : t('sessions.closedOthersMany', { count: result.data.revokedCount })
        : t('sessions.noOthers'),
    );
    await load();
  };

  const hasOthers = sessions.some((session) => !session.current);

  return (
    <section className="stack" aria-labelledby="sessions-title">
      <div className="section-heading">
        <div>
          <h2 id="sessions-title">{t('sessions.title')}</h2>
          <p>{t('sessions.subtitle')}</p>
        </div>
        <button
          className="text-link"
          type="button"
          onClick={() => setConfirmingCloseOthers(true)}
          disabled={!hasOthers || busyAll || loading}
        >
          {busyAll ? t('sessions.closing') : t('sessions.closeOthers')}
        </button>
      </div>

      {confirmingCloseOthers ? (
        <div className="moderation-context" role="alertdialog" aria-labelledby="sessions-confirm-title">
          <p id="sessions-confirm-title" style={{ margin: '0 0 10px' }}>
            {t('sessions.confirmCloseOthers')}
          </p>
          <div className="modal-actions">
            <button className="ghost" type="button" onClick={() => setConfirmingCloseOthers(false)}>
              {t('common.cancel')}
            </button>
            <button className="btn-danger" type="button" onClick={() => void closeOthers()}>
              {t('sessions.confirmYes')}
            </button>
          </div>
        </div>
      ) : null}

      {error ? (
        <div className="auth-error" role="alert">
          {error}
          <button className="text-link" type="button" style={{ marginLeft: 8 }} onClick={() => void load()}>
            {t('common.retry')}
          </button>
        </div>
      ) : null}

      {notice ? (
        <p className="auth-success" role="status" style={{ margin: 0 }}>
          {notice}
        </p>
      ) : null}

      {loading ? <p className="muted small">{t('sessions.loading')}</p> : null}

      {!loading && sessions.length === 0 && !error ? (
        <p className="hint">{t('sessions.empty')}</p>
      ) : null}

      {sessions.map((session) => (
        <section className="device-card card" key={session.id}>
          <span>
            <Icon name={session.current ? 'check' : 'user'} />
          </span>
          <div>
            <b title={session.deviceInfo ?? undefined}>{formatDevice(session.deviceInfo, t('sessions.unknownDevice'))}</b>
            <small>
              {session.ipAddress ? `${session.ipAddress} · ` : ''}
              {session.current ? t('sessions.current') : t('sessions.startedAt', { date: formatDate(session.createdAt, language) })}
            </small>
          </div>
          {session.current ? (
            <span className="status-pill safe">{t('sessions.thisDevice')}</span>
          ) : (
            <button
              className="secondary"
              type="button"
              disabled={busyId === session.id || busyAll}
              onClick={() => void closeOne(session)}
            >
              {busyId === session.id ? t('sessions.closing') : t('nav.logout')}
            </button>
          )}
        </section>
      ))}
    </section>
  );
}
