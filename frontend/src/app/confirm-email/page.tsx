'use client';

import { useEffect, useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { confirmEmailChange } from '@/lib/account';
import AuthCard from '@/components/wy/AuthCard';
import Icon from '@/components/wy/Icon';
import { useI18n } from '@/components/providers/I18nProvider';

function ConfirmEmailLogic() {
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('');

  const token = useSearchParams().get('token');
  const router = useRouter();
  const { t } = useI18n();

  useEffect(() => {
    if (!token) {
      setStatus('error');
      return;
    }

    const confirm = async () => {
      const result = await confirmEmailChange(token);

      if (result.status !== 'ok') {
        setStatus('error');
        setMessage(result.message);
        return;
      }

      setStatus('success');
      setMessage(result.data.message);
    };

    void confirm();
  }, [token]);

  return (
    <div className="center">
      {status === 'loading' && (
        <>
          <span className="spin" />
          <p className="auth-note">{t('emailConfirm.checking')}</p>
        </>
      )}

      {status === 'success' && (
        <>
          <div className="status-icon ok">
            <Icon name="check" />
          </div>
          <h1>{t('emailConfirm.successTitle')}</h1>
          <p className="auth-note">{message}</p>
          <button className="primary" type="button" onClick={() => router.push('/login')}>
            {t('session.expiredCta')}
          </button>
        </>
      )}

      {status === 'error' && (
        <>
          <div className="status-icon err">
            <Icon name="x" />
          </div>
          <h1>{t('emailConfirm.errorTitle')}</h1>
          <p className="auth-note">{message || t('emailConfirm.invalidLink')}</p>
          <button className="primary" type="button" onClick={() => router.push('/cuenta')}>
            {t('emailConfirm.backToAccount')}
          </button>
        </>
      )}
    </div>
  );
}

export default function ConfirmEmailPage() {
  const { t } = useI18n();

  return (
    <AuthCard>
      <Suspense fallback={<p className="auth-note">{t('common.loading')}</p>}>
        <ConfirmEmailLogic />
      </Suspense>
    </AuthCard>
  );
}
