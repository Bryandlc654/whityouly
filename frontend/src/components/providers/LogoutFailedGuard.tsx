'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Icon from '@/components/wy/Icon';
import { useI18n } from '@/components/providers/I18nProvider';
import { logout } from '@/lib/auth';
import { LOGOUT_FAILED_EVENT } from '@/lib/logout-flow';

export default function LogoutFailedGuard() {
  const router = useRouter();
  const { t } = useI18n();
  const [failed, setFailed] = useState(false);
  const [allSessions, setAllSessions] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const retryRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onFailed = (event: Event) => {
      const detail = (event as CustomEvent<{ allSessions?: boolean }>).detail;
      setAllSessions(detail?.allSessions === true);
      setFailed(true);
      setRetrying(false);
    };
    window.addEventListener(LOGOUT_FAILED_EVENT, onFailed);
    return () => window.removeEventListener(LOGOUT_FAILED_EVENT, onFailed);
  }, []);

  useEffect(() => {
    if (failed) retryRef.current?.focus();
  }, [failed]);

  const retry = useCallback(async () => {
    if (retrying) return;
    setRetrying(true);
    const ok = await logout(allSessions);
    setRetrying(false);
    if (ok) {
      setFailed(false);
      router.replace('/login');
    }
  }, [allSessions, retrying, router]);

  const dismiss = useCallback(() => {
    setFailed(false);
  }, []);

  if (!failed) return null;

  return (
    <div className="wy">
      <div className="modal-layer session-expired-layer">
        <section
          className="modal session-expired-modal logout-failed-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="logoutFailedTitle"
        >
          <div className="modal-head">
            <div>
              <span className="micro-label">{t('logoutFailed.kicker')}</span>
              <h2 id="logoutFailedTitle">{t('logoutFailed.title')}</h2>
              <p>{t('logoutFailed.copy')}</p>
            </div>
            <span className="session-expired-icon" aria-hidden="true">
              <Icon name="lock" />
            </span>
          </div>
          <div className="modal-actions">
            <button className="ghost" type="button" onClick={dismiss} disabled={retrying}>
              {t('logoutFailed.dismiss')}
            </button>
            <button
              ref={retryRef}
              className="primary"
              type="button"
              onClick={() => void retry()}
              disabled={retrying}
            >
              {retrying ? t('logoutFailed.retrying') : t('logoutFailed.retry')}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
