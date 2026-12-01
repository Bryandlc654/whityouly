'use client';

import { useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { API_URL, extractErrorMessage } from '@/lib/api';
import AuthCard from '@/components/wy/AuthCard';
import { useHydrated } from '@/lib/useHydrated';
import { useI18n } from '@/components/providers/I18nProvider';

function ResetPasswordForm() {
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');

  const searchParams = useSearchParams();
  const token = searchParams.get('token');
  const router = useRouter();
  const { t } = useI18n();

  // Evita el envío nativo (GET) antes de hidratar el formulario.
  const hydrated = useHydrated();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      setError(t('auth.reset.invalidToken'));
      return;
    }

    setLoading(true);
    setError('');

    try {
      const res = await fetch(`${API_URL}/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(extractErrorMessage(data, t('auth.reset.error')));
      }

      setSuccess(data.message);
      setTimeout(() => router.push('/login'), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('auth.reset.error'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {error ? <div className="auth-error">{error}</div> : null}
      {success ? <div className="auth-success">{success}</div> : null}

      <form method="post" onSubmit={handleSubmit}>
        <label htmlFor="password">{t('auth.newPassword')}</label>
        <input
          id="password"
          name="password"
          type="password"
          placeholder={t('auth.register.passwordPlaceholder')}
          autoComplete="new-password"
          required
          minLength={8}
          maxLength={72}
          pattern="(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}"
          title={t('auth.reset.passwordHint')}
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
        />

        <button className="primary" type="submit" disabled={!hydrated || loading || !!success}>
          {loading
            ? t('auth.reset.saving')
            : success
              ? t('auth.reset.saved')
              : t('auth.reset.submit')}
        </button>
      </form>
    </>
  );
}

export default function ResetPasswordPage() {
  const { t } = useI18n();

  return (
    <AuthCard title={t('auth.reset.title')} subtitle={t('auth.reset.subtitle')}>
      <Suspense fallback={<p className="auth-note">{t('common.loading')}</p>}>
        <ResetPasswordForm />
      </Suspense>
    </AuthCard>
  );
}
