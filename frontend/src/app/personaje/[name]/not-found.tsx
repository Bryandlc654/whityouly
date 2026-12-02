import Link from 'next/link';
import { cookies } from 'next/headers';
import Icon from '@/components/wy/Icon';
import ProfileShell from '@/components/wy/ProfileShell';
import { DEFAULT_LANGUAGE, translate, type Language } from '@/lib/i18n/messages';

async function currentLanguage(): Promise<Language> {
  const value = (await cookies()).get('withyouly-language')?.value?.toLowerCase().slice(0, 2);
  return value === 'en' ? 'en' : DEFAULT_LANGUAGE;
}

export default async function ProfileNotFound() {
  const language = await currentLanguage();
  const t = (key: string) => translate(language, key);

  return (
    <ProfileShell publicPage>
      <section className="screen">
        <div className="auth-card card center">
          <div className="status-icon err">
            <Icon name="lock" />
          </div>
          <h1>{t('publicProfile.missing.title')}</h1>
          <p className="auth-note">{t('publicProfile.missing.copy')}</p>
          <Link
            href="/explorar"
            className="primary"
            style={{ display: 'grid', placeItems: 'center', textDecoration: 'none' }}
          >
            {t('publicProfile.missing.cta')}
          </Link>
        </div>
      </section>
    </ProfileShell>
  );
}
