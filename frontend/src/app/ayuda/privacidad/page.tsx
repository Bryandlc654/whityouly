'use client';

import { useRouter } from 'next/navigation';
import Icon from '@/components/wy/Icon';
import ProfileShell from '@/components/wy/ProfileShell';
import { useI18n } from '@/components/providers/I18nProvider';

const TIPS = [
  { titleKey: 'help.privacy.tip1.title', bodyKey: 'help.privacy.tip1.copy' },
  { titleKey: 'help.privacy.tip2.title', bodyKey: 'help.privacy.tip2.copy' },
  { titleKey: 'help.privacy.tip3.title', bodyKey: 'help.privacy.tip3.copy' },
  { titleKey: 'help.privacy.tip4.title', bodyKey: 'help.privacy.tip4.copy' },
];

export default function PrivacyGuidePage() {
  const router = useRouter();
  const { t } = useI18n();

  return (
    <ProfileShell>
      <section className="screen help-v58 help-subpage">
        <div className="screen-back">
          <button className="ghost" type="button" onClick={() => router.push('/ayuda')}>
            {t('help.back')}
          </button>
          <div>
            <h1>{t('help.privacy.title')}</h1>
            <p>{t('help.privacy.subtitle')}</p>
          </div>
        </div>

        <section className="card privacy-guide-card">
          <div className="privacy-checklist">
            {TIPS.map((tip) => (
              <div key={tip.titleKey}>
                <Icon name="check" />
                <span>
                  <b>{t(tip.titleKey)}</b>
                  <small>{t(tip.bodyKey)}</small>
                </span>
              </div>
            ))}
          </div>
          <button className="primary" type="button" onClick={() => router.push('/crear')}>
            {t('help.privacy.cta')}
          </button>
        </section>
      </section>
    </ProfileShell>
  );
}
