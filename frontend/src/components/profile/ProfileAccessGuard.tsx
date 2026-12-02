'use client';

import { useEffect, useState } from 'react';
import { listAuthorPreferences } from '@/lib/contentPreferences';
import { ensureAccessToken } from '@/lib/auth';
import Icon from '@/components/wy/Icon';
import { useI18n } from '@/components/providers/I18nProvider';

/**
 * Oculta el perfil cuando la persona autenticada bloqueó a su autor.
 *
 * El perfil público sigue siendo accesible sin sesión —igual que en cualquier
 * red social—, pero desde la cuenta que bloqueó no se muestra ni se puede
 * interactuar con él. El backend aplica además el bloqueo en relatos,
 * comentarios, seguimientos, notificaciones y recomendaciones.
 */
export default function ProfileAccessGuard({
  authorName,
  children,
}: {
  authorName: string;
  children: React.ReactNode;
}) {
  const { t } = useI18n();
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    let active = true;
    void ensureAccessToken().then(async (token) => {
      if (!active || !token) return;
      const result = await listAuthorPreferences();
      if (!active || result.status !== 'ok') return;
      const name = authorName.trim().toLowerCase();
      setBlocked(
        result.data.some(
          (item) => item.kind === 'BLOCK' && item.authorName.trim().toLowerCase() === name,
        ),
      );
    });

    return () => {
      active = false;
    };
  }, [authorName]);

  if (!blocked) {
    return <>{children}</>;
  }

  return (
    <section className="screen">
      <div className="auth-card card center">
        <div className="status-icon" aria-hidden="true">
          <Icon name="lock" />
        </div>
        <h1>{t('publicProfile.blocked.title')}</h1>
        <p className="auth-note">
          {t('publicProfile.blocked.copy')}
        </p>
      </div>
    </section>
  );
}
