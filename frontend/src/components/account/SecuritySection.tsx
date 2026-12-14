'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  changePassword,
  disableMfa,
  fetchMfaStatus,
  regenerateRecoveryCodes,
  requestEmailChange,
  type Account,
  type LoadResult,
  type MfaStatus,
} from '@/lib/account';
import { API_URL, extractErrorMessage } from '@/lib/api';
import { authFetch, tokenStorage } from '@/lib/auth';
import { useI18n } from '@/components/providers/I18nProvider';

type Status = { kind: 'ok' | 'error'; text: string } | null;

const PASSWORD_RULE_KEYS = ['security.rule.minLength', 'security.rule.mix'];

/**
 * El alta y la confirmación de MFA exigen la contraseña actual (una sesión
 * robada no debe poder enrolar su propio autenticador). Se llama directamente
 * a la API para enviar `currentPassword` sin cambiar el contrato de `account`.
 */
async function postMfa<T>(
  path: string,
  body: unknown,
  fallback: string,
): Promise<LoadResult<T>> {
  let response: Response;

  try {
    response = await authFetch(`${API_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    return { status: 'error', message: 'No se pudo contactar con el servidor.' };
  }

  if (!response.ok) {
    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      /* respuesta sin JSON: se usa el mensaje genérico */
    }
    return { status: 'error', message: extractErrorMessage(payload, fallback) };
  }

  try {
    return { status: 'ok', data: (await response.json()) as T };
  } catch {
    return { status: 'error', message: fallback };
  }
}

export default function SecuritySection({ account }: { account: Account }) {
  const router = useRouter();
  const { t } = useI18n();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [repeatPassword, setRepeatPassword] = useState('');
  const [passwordStatus, setPasswordStatus] = useState<Status>(null);
  const [savingPassword, setSavingPassword] = useState(false);

  const [newEmail, setNewEmail] = useState('');
  const [emailPassword, setEmailPassword] = useState('');
  const [emailStatus, setEmailStatus] = useState<Status>(null);
  const [savingEmail, setSavingEmail] = useState(false);

  const [mfa, setMfa] = useState<MfaStatus | null>(null);
  const [mfaSetup, setMfaSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [mfaPassword, setMfaPassword] = useState('');
  const [mfaConfirmPassword, setMfaConfirmPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [mfaStatus, setMfaStatus] = useState<Status>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [disablePassword, setDisablePassword] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [mfaBusy, setMfaBusy] = useState(false);
  const [regenPassword, setRegenPassword] = useState('');
  const [regenCode, setRegenCode] = useState('');
  const [regenBusy, setRegenBusy] = useState(false);
  const [regenStatus, setRegenStatus] = useState<Status>(null);

  useEffect(() => {
    void fetchMfaStatus().then((result) => {
      if (result.status === 'ok') setMfa(result.data);
    });
  }, []);

  const repeatMismatch = repeatPassword !== '' && repeatPassword !== newPassword;
  const passwordReady =
    currentPassword.length > 0 &&
    newPassword.length >= 8 &&
    newPassword === repeatPassword &&
    !repeatMismatch;

  async function submitPassword(event: React.FormEvent) {
    event.preventDefault();
    setSavingPassword(true);
    setPasswordStatus(null);

    const result = await changePassword({ currentPassword, newPassword });

    setSavingPassword(false);

    if (result.status !== 'ok') {
      setPasswordStatus({ kind: 'error', text: result.message });
      return;
    }

    // El backend revoca todas las sesiones, así que la de este dispositivo deja
    // de servir. Se limpia el token y se vuelve al login con el aviso a mano.
    tokenStorage.clear();
    router.replace('/login?motivo=clave');
  }

  async function submitEmail(event: React.FormEvent) {
    event.preventDefault();
    setSavingEmail(true);
    setEmailStatus(null);

    const result = await requestEmailChange({ newEmail, currentPassword: emailPassword });

    setSavingEmail(false);

    if (result.status === 'ok') {
      setEmailStatus({ kind: 'ok', text: result.data.message });
      setNewEmail('');
      setEmailPassword('');
      return;
    }

    setEmailStatus({ kind: 'error', text: result.message });
  }

  async function startMfaSetup(event: React.FormEvent) {
    event.preventDefault();
    if (!mfaPassword) return;

    setMfaBusy(true);
    setMfaStatus(null);
    const result = await postMfa<{ secret: string; otpauthUrl: string }>(
      '/auth/mfa/setup',
      { currentPassword: mfaPassword },
      'No se pudo iniciar MFA.',
    );
    setMfaBusy(false);
    if (result.status !== 'ok') {
      setMfaStatus({ kind: 'error', text: result.message });
      return;
    }
    setMfaSetup(result.data);
  }

  async function confirmMfaSetup(event: React.FormEvent) {
    event.preventDefault();
    setMfaBusy(true);
    setMfaStatus(null);
    const result = await postMfa<{ recoveryCodes: string[] }>(
      '/auth/mfa/enable',
      { code: mfaCode, currentPassword: mfaConfirmPassword },
      'El código no es válido.',
    );
    setMfaBusy(false);
    if (result.status !== 'ok') {
      setMfaStatus({ kind: 'error', text: result.message });
      return;
    }
    setRecoveryCodes(result.data.recoveryCodes);
    setMfa({ enabled: true, recoveryCodesRemaining: result.data.recoveryCodes.length });
    setMfaSetup(null);
    setMfaCode('');
    setMfaPassword('');
    setMfaConfirmPassword('');
    setMfaStatus({ kind: 'ok', text: t('security.mfaEnabledToast') });
  }

  async function submitRegenerateRecoveryCodes(event: React.FormEvent) {
    event.preventDefault();
    setRegenBusy(true);
    setRegenStatus(null);
    const result = await regenerateRecoveryCodes(regenCode, regenPassword);
    setRegenBusy(false);
    if (result.status !== 'ok') {
      setRegenStatus({ kind: 'error', text: result.message });
      return;
    }
    setRecoveryCodes(result.data.recoveryCodes);
    setMfa({ enabled: true, recoveryCodesRemaining: result.data.recoveryCodes.length });
    setRegenPassword('');
    setRegenCode('');
    setRegenStatus({ kind: 'ok', text: t('security.recoveryRegenerated') });
  }

  async function submitDisableMfa(event: React.FormEvent) {
    event.preventDefault();
    setMfaBusy(true);
    setMfaStatus(null);
    const result = await disableMfa({ password: disablePassword, code: disableCode });
    setMfaBusy(false);
    if (result.status !== 'ok') {
      setMfaStatus({ kind: 'error', text: result.message });
      return;
    }
    setMfa({ enabled: false, recoveryCodesRemaining: 0 });
    setDisablePassword('');
    setDisableCode('');
    setMfaPassword('');
    setMfaConfirmPassword('');
    setRecoveryCodes(null);
    setMfaStatus({ kind: 'ok', text: t('security.mfaDisabledToast') });
  }

  return (
    <section aria-labelledby="seguridad-title" className="stack">
      <form onSubmit={submitPassword} className="card pad stack">
        <div>
          <h2 id="seguridad-title" className="h-section">
            {t('security.title')}
          </h2>
          <label className="field-label">{t('security.passwordLabel')}</label>
        </div>

        <label className="field-label" style={{ marginTop: 0 }}>
          {t('security.currentPassword')}
          <input
            className="field"
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            required
          />
        </label>

        <label className="field-label" style={{ marginTop: 0 }}>
          {t('security.newPassword')}
          <input
            className="field"
            type="password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            required
          />
        </label>

        <label className="field-label" style={{ marginTop: 0 }}>
          {t('security.repeatPassword')}
          <input
            className={`field ${repeatMismatch ? 'field-error' : ''}`}
            type="password"
            autoComplete="new-password"
            value={repeatPassword}
            onChange={(event) => setRepeatPassword(event.target.value)}
            aria-invalid={repeatMismatch}
            required
          />
        </label>

        {repeatMismatch ? (
          <p role="alert" className="auth-error" style={{ margin: 0 }}>
            {t('security.mismatch')}
          </p>
        ) : null}

        <div className="tip">
          <b>{t('security.requirements')}</b> {PASSWORD_RULE_KEYS.map((key) => t(key)).join(' · ')}.
        </div>

        {passwordStatus ? (
          <p role="alert" className="auth-error" style={{ margin: 0 }}>
            {passwordStatus.text}
          </p>
        ) : null}

        <p className="hint" style={{ margin: 0 }}>
          {t('security.sessionsWarning')}
        </p>

        <div>
          <button type="submit" className="primary" disabled={!passwordReady || savingPassword}>
            {savingPassword ? t('security.changing') : t('security.changePassword')}
          </button>
        </div>
      </form>

      <div className="card pad stack">
        <div>
          <h2 className="h-section">{t('security.mfaTitle')}</h2>
          <p className="hint" style={{ margin: 0 }}>
            {t('security.mfaIntro')}
          </p>
        </div>

        {mfaStatus ? (
          <p
            role="status"
            className={mfaStatus.kind === 'ok' ? 'auth-success' : 'auth-error'}
            style={{ margin: 0 }}
          >
            {mfaStatus.text}
          </p>
        ) : null}

        {mfa?.enabled ? (
          <>
            <form onSubmit={submitDisableMfa} className="stack">
              <p className="hint" style={{ margin: 0 }}>
                {t('security.mfaEnabledPrefix')} <b>{mfa.recoveryCodesRemaining}</b>.
              </p>
              <label className="field-label" style={{ marginTop: 0 }}>
                {t('security.currentPassword')}
                <input
                  className="field"
                  type="password"
                  autoComplete="current-password"
                  value={disablePassword}
                  onChange={(event) => setDisablePassword(event.target.value)}
                  required
                />
              </label>
              <label className="field-label" style={{ marginTop: 0 }}>
                {t('security.code6')}
                <input
                  className="field"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={disableCode}
                  onChange={(event) => setDisableCode(event.target.value)}
                  required
                />
              </label>
              <div>
                <button
                  type="submit"
                  className="btn-outline"
                  disabled={mfaBusy || !disablePassword || disableCode.length < 6}
                >
                  {mfaBusy ? t('security.disabling') : t('security.disableMfa')}
                </button>
              </div>
            </form>

            <form onSubmit={submitRegenerateRecoveryCodes} className="stack">
              <div>
                <b>{t('security.regenerateRecovery')}</b>
                <p className="hint" style={{ margin: '4px 0 0' }}>
                  {t('security.regenerateRecoveryHint')}
                </p>
              </div>
              <label className="field-label" style={{ marginTop: 0 }}>
                {t('security.currentPassword')}
                <input
                  className="field"
                  type="password"
                  autoComplete="current-password"
                  value={regenPassword}
                  onChange={(event) => setRegenPassword(event.target.value)}
                  required
                />
              </label>
              <label className="field-label" style={{ marginTop: 0 }}>
                {t('security.code6')}
                <input
                  className="field"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={regenCode}
                  onChange={(event) => setRegenCode(event.target.value)}
                  required
                />
              </label>
              {regenStatus ? (
                <p
                  role="status"
                  className={regenStatus.kind === 'ok' ? 'auth-success' : 'auth-error'}
                  style={{ margin: 0 }}
                >
                  {regenStatus.text}
                </p>
              ) : null}
              <div>
                <button
                  type="submit"
                  className="secondary"
                  disabled={regenBusy || !regenPassword || regenCode.length < 6}
                >
                  {regenBusy ? t('security.regenerating') : t('security.regenerateRecovery')}
                </button>
              </div>
            </form>
          </>
        ) : mfaSetup ? (
          <form onSubmit={confirmMfaSetup} className="stack">
            <p className="hint" style={{ margin: 0 }}>
              {t('security.mfaSetupIntro')}
            </p>
            <code style={{ wordBreak: 'break-all' }}>{mfaSetup.secret}</code>
            <p className="hint" style={{ margin: 0, wordBreak: 'break-all' }}>
              {mfaSetup.otpauthUrl}
            </p>
            <label className="field-label" style={{ marginTop: 0 }}>
              {t('security.currentPassword')}
              <input
                className="field"
                type="password"
                autoComplete="current-password"
                value={mfaConfirmPassword}
                onChange={(event) => setMfaConfirmPassword(event.target.value)}
                required
              />
            </label>
            <label className="field-label" style={{ marginTop: 0 }}>
              {t('security.code6')}
              <input
                className="field"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={mfaCode}
                onChange={(event) => setMfaCode(event.target.value)}
                required
              />
            </label>
            <div>
              <button
                type="submit"
                className="primary"
                disabled={mfaBusy || mfaCode.length < 6 || mfaConfirmPassword.length === 0}
              >
                {mfaBusy ? t('security.activating') : t('security.enableMfa')}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={startMfaSetup} className="stack">
            <label className="field-label" style={{ marginTop: 0 }}>
              {t('security.currentPassword')}
              <input
                className="field"
                type="password"
                autoComplete="current-password"
                value={mfaPassword}
                onChange={(event) => setMfaPassword(event.target.value)}
                required
              />
            </label>
            <p className="hint" style={{ margin: 0 }}>
              {t('security.mfaSetupPasswordHint')}
            </p>
            <div>
              <button
                type="submit"
                className="primary"
                disabled={mfaBusy || mfaPassword.length === 0}
              >
                {mfaBusy ? t('security.generating') : t('security.enableMfa')}
              </button>
            </div>
          </form>
        )}

        {recoveryCodes ? (
          <div className="tip">
            <b>{t('security.recoveryTitle')}</b> {t('security.recoveryNote')}
            <ul style={{ margin: '8px 0 0', columns: 2 }}>
              {recoveryCodes.map((code) => (
                <li key={code} style={{ fontFamily: 'monospace' }}>
                  {code}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      <form onSubmit={submitEmail} className="card pad stack">
        <div>
          <h2 className="h-section">{t('security.emailTitle')}</h2>
          <p className="hint" style={{ margin: 0 }}>
            {t('security.emailNow')} <strong>{account.email}</strong>
            {account.isEmailVerified ? t('security.emailVerified') : t('security.emailUnverified')}
            {t('security.emailHint')}
          </p>
        </div>

        <label className="field-label" style={{ marginTop: 0 }}>
          {t('security.newEmail')}
          <input
            className="field"
            type="email"
            autoComplete="email"
            value={newEmail}
            onChange={(event) => setNewEmail(event.target.value)}
            required
          />
        </label>

        <label className="field-label" style={{ marginTop: 0 }}>
          {t('security.yourCurrentPassword')}
          <input
            className="field"
            type="password"
            autoComplete="current-password"
            value={emailPassword}
            onChange={(event) => setEmailPassword(event.target.value)}
            required
          />
        </label>

        {emailStatus ? (
          <p
            role="status"
            className={emailStatus.kind === 'ok' ? 'auth-success' : 'auth-error'}
            style={{ margin: 0 }}
          >
            {emailStatus.text}
          </p>
        ) : null}

        <div>
          <button
            type="submit"
            className="btn-outline"
            disabled={savingEmail || newEmail.length === 0 || emailPassword.length === 0}
          >
            {savingEmail ? t('security.sending') : t('security.changeEmail')}
          </button>
        </div>
      </form>
    </section>
  );
}
