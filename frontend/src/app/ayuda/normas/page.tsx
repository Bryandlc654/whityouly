'use client';

import { useRouter } from 'next/navigation';
import Icon from '@/components/wy/Icon';
import type { IconName } from '@/components/wy/icons';
import ProfileShell from '@/components/wy/ProfileShell';
import { useI18n } from '@/components/providers/I18nProvider';

const GUIDELINES: { icon: IconName; titleKey: string; bodyKey: string }[] = [
  {
    icon: 'heart',
    titleKey: 'help.norms.g1.title',
    bodyKey: 'help.norms.g1.copy',
  },
  {
    icon: 'shield',
    titleKey: 'help.norms.g2.title',
    bodyKey: 'help.norms.g2.copy',
  },
  {
    icon: 'message',
    titleKey: 'help.norms.g3.title',
    bodyKey: 'help.norms.g3.copy',
  },
  {
    icon: 'flag',
    titleKey: 'help.norms.g4.title',
    bodyKey: 'help.norms.g4.copy',
  },
];

export default function CommunityGuidelinesPage() {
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
            <h1>{t('help.norms.title')}</h1>
            <p>{t('help.norms.subtitle')}</p>
          </div>
        </div>

        <div className="help-grid">
          {GUIDELINES.map((guideline) => (
            <article className="card help-card" key={guideline.titleKey}>
              <span>
                <Icon name={guideline.icon} />
              </span>
              <h3>{t(guideline.titleKey)}</h3>
              <p>{t(guideline.bodyKey)}</p>
            </article>
          ))}
        </div>

        <div className="tip">
          <b>{t('help.norms.tipTitle')}</b>
          <br />
          {t('help.norms.tipCopy')}
        </div>
      </section>
    </ProfileShell>
  );
}
