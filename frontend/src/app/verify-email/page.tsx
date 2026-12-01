'use client';

import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { API_URL, extractErrorMessage } from '@/lib/api';
import AuthCard from '@/components/wy/AuthCard';
import Icon from '@/components/wy/Icon';
import { useI18n } from '@/components/providers/I18nProvider';

function VerifyEmailLogic() {
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('');

  const searchParams = useSearchParams();
  const token = searchParams.get('token');
  const router = useRouter();
  const { t } = useI18n();

  useEffect(() => {
    if (!token) {
      setStatus('error');
      return;
    }

    const verify = async () => {
      try {
        const res = await fetch(`${API_URL}/auth/verify-email`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token }),
        });

        const data = await res.json();

        if (!res.ok) {
          throw new Error(extractErrorMessage(data, t('emailVerify.error')));
        }

        setStatus('success');
        setMessage(data.message || '');

        setTimeout(() => {
          router.push('/login');
        }, 3000);
      } catch (err) {
        setStatus('error');
        setMessage(err instanceof Error ? err.message : t('emailVerify.error'));
      }
    };

    verify();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, router]);

  return (
    <div className="center">
      {status === 'loading' && (
        <>
          <span className="spin" />
          <p className="auth-note">{t('emailVerify.checking')}</p>
        </>
      )}

      {status === 'success' && (
        <>
          <div className="status-icon ok">
            <Icon name="check" />
          </div>
          <h1>{t('emailVerify.successTitle')}</h1>
          <p className="auth-note">{message || t('emailVerify.success')}</p>
          <p className="auth-note">{t('emailVerify.redirecting')}</p>
        </>
      )}

      {status === 'error' && (
        <>
          <div className="status-icon err">
            <Icon name="x" />
          </div>
          <h1>{t('emailVerify.errorTitle')}</h1>
          <p className="auth-note">{message || t('emailVerify.invalidLink')}</p>
          <button className="primary" type="button" onClick={() => router.push('/login')}>
            {t('emailVerify.backToLogin')}
          </button>
        </>
      )}
    </div>
  );
}

export default function VerifyEmailPage() {
  const { t } = useI18n();

  return (
    <AuthCard>
      <Suspense fallback={<p className="auth-note">{t('common.loading')}</p>}>
        <VerifyEmailLogic />
      </Suspense>
    </AuthCard>
  );
}
