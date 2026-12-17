'use client';

import { useRouter } from 'next/navigation';
import { useI18n } from '@/components/providers/I18nProvider';

/**
 * Riel derecho para personas invitadas en Inicio y Explorar. Reproduce la
 * tarjeta de la demo live con las dos salidas de preferencias.
 */
export default function GuestInvite({ onJoin }: { onJoin: () => void }) {
  const router = useRouter();
  const { t } = useI18n();

  return (
    <section className="guest-invite">
      <h2>{t('feed.guestInvite.title')}</h2>
      <p>{t('feed.guestInvite.copy')}</p>
      <button className="primary" type="button" onClick={onJoin}>
        {t('join.createAccount')}
      </button>
      <button
        className="text-link"
        type="button"
        onClick={() => router.push('/cuenta/preferencias')}
      >
        {t('feed.guestInvite.language')}
      </button>
      <button
        className="text-link"
        type="button"
        onClick={() => router.push('/cuenta/preferencias')}
      >
        {t('prefs.appearance')}
      </button>
    </section>
  );
}
