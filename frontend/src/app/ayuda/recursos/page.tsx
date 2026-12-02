'use client';

import { useRouter } from 'next/navigation';
import ProfileShell from '@/components/wy/ProfileShell';
import EmergencyResources from '@/components/wy/EmergencyResources';
import { useI18n } from '@/components/providers/I18nProvider';

export default function EmergencyResourcesPage() {
  const router = useRouter();
  const { t } = useI18n();

  return (
    <ProfileShell>
      <section className="screen help-v58 urgent-help-page">
        <div className="screen-back">
          <button className="ghost" type="button" onClick={() => router.push('/ayuda')}>
            {t('help.back')}
          </button>
          <div>
            <h1>{t('help.resources.title')}</h1>
            <p>{t('help.resources.subtitle')}</p>
          </div>
        </div>

        <EmergencyResources />

        <div className="tip">{t('help.resources.tip')}</div>
      </section>
    </ProfileShell>
  );
}
