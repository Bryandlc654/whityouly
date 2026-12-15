import Link from 'next/link';
import { cookies } from 'next/headers';
import Icon from '@/components/wy/Icon';
import LanguageSwitcher from '@/components/wy/LanguageSwitcher';
import ThemeToggle from '@/components/wy/ThemeToggle';
import type { IconName } from '@/components/wy/icons';
import { DEFAULT_LANGUAGE, translate, type Language } from '@/lib/i18n/messages';

const FEATURES: { icon: IconName; titleKey: string; textKey: string }[] = [
  {
    icon: 'shield',
    titleKey: 'presentation.feature1.title',
    textKey: 'presentation.feature1.copy',
  },
  {
    icon: 'lock',
    titleKey: 'presentation.feature2.title',
    textKey: 'presentation.feature2.copy',
  },
  {
    icon: 'eye',
    titleKey: 'presentation.feature3.title',
    textKey: 'presentation.feature3.copy',
  },
  {
    icon: 'user',
    titleKey: 'presentation.feature4.title',
    textKey: 'presentation.feature4.copy',
  },
];

const CTA = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' };

async function currentLanguage(): Promise<Language> {
  const value = (await cookies()).get('withyouly-language')?.value?.toLowerCase().slice(0, 2);
  return value === 'en' ? 'en' : DEFAULT_LANGUAGE;
}

export default async function Home() {
  const language = await currentLanguage();
  const t = (key: string) => translate(language, key);

  return (
    <div className="wy">
      <div className="landing">
        <div className="landing-top">
          <span className="brand" style={{ width: 190, height: 44 }}>
            <span className="brand-crop" role="img" aria-label="Withyouly" />
          </span>
          <nav style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <ThemeToggle />
            <LanguageSwitcher compact />
            <Link href="/login" className="secondary" style={{ textDecoration: 'none' }}>
              {t('presentation.signIn')}
            </Link>
            <Link href="/register" className="primary" style={{ ...CTA, padding: '10px 16px' }}>
              {t('auth.login.create')}
            </Link>
          </nav>
        </div>

        <section className="landing-hero">
          <h1>{t('presentation.hero.title')}</h1>
          <p>{t('presentation.hero.copy')}</p>
          <div className="landing-actions">
            <Link href="/register" className="primary" style={{ ...CTA, padding: '13px 20px' }}>
              {t('presentation.hero.create')}
            </Link>
            <Link href="/login" className="secondary" style={{ ...CTA, padding: '13px 20px' }}>
              {t('presentation.hero.haveAccount')}
            </Link>
          </div>
        </section>

        <section className="landing-grid">
          {FEATURES.map((feature) => (
            <article key={feature.titleKey} className="feature card">
              <span>
                <Icon name={feature.icon} />
              </span>
              <h3>{t(feature.titleKey)}</h3>
              <p>{t(feature.textKey)}</p>
            </article>
          ))}
        </section>

        <section className="card" style={{ marginTop: 22, padding: '44px 28px', textAlign: 'center' }}>
          <h2 style={{ margin: '0 0 16px', fontSize: 26 }}>{t('presentation.cta.title')}</h2>
          <Link href="/register" className="primary" style={{ ...CTA, padding: '13px 22px' }}>
            {t('presentation.cta.button')}
          </Link>
        </section>

        <footer
          style={{
            marginTop: 22,
            padding: '16px 0 4px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <span className="brand" style={{ width: 120, height: 32 }}>
            <span className="brand-crop" role="img" aria-label="Withyouly" />
          </span>
          <nav style={{ display: 'flex', gap: 16 }}>
            <Link href="/login" className="text-link">
              {t('presentation.signIn')}
            </Link>
            <Link href="/register" className="text-link">
              {t('auth.login.create')}
            </Link>
          </nav>
        </footer>
      </div>
    </div>
  );
}
