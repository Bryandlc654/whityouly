import Link from 'next/link';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { fetchPublicProfile } from '@/lib/characters';
import Avatar from '@/components/wy/Avatar';
import Icon from '@/components/wy/Icon';
import ProfileShell from '@/components/wy/ProfileShell';
import ProfileAccessGuard from '@/components/profile/ProfileAccessGuard';
import ProfileFollowButton from '@/components/profile/ProfileFollowButton';
import { DEFAULT_LANGUAGE, translate, type Language } from '@/lib/i18n/messages';
import { localeFor } from '@/lib/i18n/format';

interface PageProps {
  params: Promise<{ name: string }>;
}

async function currentLanguage(): Promise<Language> {
  const value = (await cookies()).get('withyouly-language')?.value?.toLowerCase().slice(0, 2);
  return value === 'en' ? 'en' : DEFAULT_LANGUAGE;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { name } = await params;
  const result = await fetchPublicProfile(name);
  const language = await currentLanguage();
  const t = (key: string, vars?: Record<string, string | number>) => translate(language, key, vars);

  if (result.status === 'found') {
    const { profile } = result;

    return {
      title: t('publicProfile.meta.title', { name: profile.name }),
      description:
        profile.tagline ??
        (profile.bio
          ? profile.bio.slice(0, 160)
          : t('publicProfile.meta.description', { name: profile.name })),
    };
  }

  // Un fallo de la API no se indexa como "no existe": un título neutro evita
  // que un 429 puntual deje un perfil inexistente en los buscadores.
  return {
    title:
      result.status === 'missing'
        ? t('publicProfile.meta.notFound')
        : t('publicProfile.meta.profile'),
    // Perfiles privados o inexistentes no deben indexarse.
    robots: result.status === 'missing' ? { index: false, follow: false } : undefined,
  };
}

export default async function PublicProfilePage({ params }: PageProps) {
  const { name } = await params;
  const result = await fetchPublicProfile(name);
  const language = await currentLanguage();
  const t = (key: string, vars?: Record<string, string | number>) => translate(language, key, vars);

  // Un perfil privado responde igual que uno inexistente: el mensaje no revela
  // si ese seudónimo está registrado. Se renderiza aquí (y no con notFound())
  // para que el estado llegue en el HTML inicial, también sin JavaScript.
  if (result.status === 'missing') {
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

  // Aquí sí se distinguen: la API no pudo responder, así que no se afirma nada
  // sobre el perfil. Se ofrece reintentar en lugar de un 404 que no es cierto.
  if (result.status === 'unavailable') {
    return (
      <ProfileShell publicPage>
        <section className="screen">
          <div className="auth-card card center">
            <div className="status-icon err">
              <Icon name="x" />
            </div>
            <h1>{t('publicProfile.error.title')}</h1>
            <p className="auth-note">{t('publicProfile.error.copy')}</p>
            <a
              href={`/personaje/${encodeURIComponent(name)}`}
              className="primary"
              style={{ display: 'grid', placeItems: 'center', textDecoration: 'none' }}
            >
              {t('common.retry')}
            </a>
          </div>
        </section>
      </ProfileShell>
    );
  }

  const profile = result.profile;
  const joinDate = profile.createdAt
    ? (() => {
        const date = new Date(profile.createdAt);
        return Number.isNaN(date.getTime())
          ? null
          : new Intl.DateTimeFormat(localeFor(language), {
              month: 'long',
              year: 'numeric',
            }).format(date);
      })()
    : null;

  return (
    <ProfileShell publicPage>
      <ProfileAccessGuard authorName={profile.name}>
        <section className="screen">
          <section className="profile-card card">
          <div className="profile-top">
            <Avatar
              initials={profile.name.trim().charAt(0).toUpperCase()}
              avatarUrl={profile.avatarUrl}
              size="lg"
              alt={t('publicProfile.avatarAlt', { name: profile.name })}
            />
            <div className="profile-copy">
              <span className="privacy-badge">
                <Icon name="shield" /> {t('publicProfile.aliasBadge')}
              </span>
              <h1>{profile.name}</h1>
              <p>
                {profile.tagline ?? t('publicProfile.defaultTagline')}
                {joinDate ? t('publicProfile.joinDate', { date: joinDate }) : ''}
              </p>
            </div>
          </div>

          <p className="profile-bio">
            {profile.bio ?? t('publicProfile.bioEmpty')}
          </p>

          {profile.interests.length > 0 ? (
            <div
              className="post-tags"
              style={{ marginTop: 14 }}
              aria-label={t('publicProfile.interestsAria')}
            >
              {profile.interests.map((interest) => (
                <span key={interest} className="tag">
                  {interest}
                </span>
              ))}
            </div>
          ) : null}
        </section>

        {profile.stats ? (
          <div className="profile-stats card pad">
            <Link
              href={`/seguidores/${encodeURIComponent(profile.name)}`}
              className="profile-stat"
              aria-label={t('publicProfile.followersAria', { name: profile.name })}
            >
              <b>{profile.stats.followers}</b>
              <span>{t('common.followers')}</span>
            </Link>
            {profile.showFollowing ? (
              <Link
                href={`/seguidores/${encodeURIComponent(profile.name)}?tab=following`}
                className="profile-stat"
                aria-label={t('publicProfile.followingAria', { name: profile.name })}
              >
                <b>{profile.stats.following}</b>
                <span>{t('common.following')}</span>
              </Link>
            ) : (
              <div className="profile-stat is-static">
                <b>{profile.stats.following}</b>
                <span>{t('common.following')}</span>
              </div>
            )}
            <div className="profile-stat is-static">
              <b>{profile.stats.companionshipsReceived}</b>
              <span>{t('post.withYou')}</span>
            </div>
            <div className="profile-stat is-static">
              <b>{profile.stats.stories}</b>
              <span>{t('common.stories')}</span>
            </div>
          </div>
        ) : null}

        <div className="profile-links">
          <ProfileFollowButton name={profile.name} />
          <Link
            href={`/seguidores/${encodeURIComponent(profile.name)}`}
            className="text-link"
          >
            {t('publicProfile.viewFollowers')}
          </Link>
        </div>

        {profile.featuredStories && profile.featuredStories.length > 0 ? (
          <section className="card pad profile-stories">
            <h2 className="h-section">{t('publicProfile.featured')}</h2>
            {profile.featuredStories.map((story) => (
              <div key={story.id} className="profile-story">
                <h3>{story.title}</h3>
                <p className="muted small">{story.category ?? t('publicProfile.storyFallback')}</p>
                {story.opening?.content ? <p className="post-text clamp">{story.opening.content}</p> : null}
              </div>
            ))}
          </section>
        ) : null}

        {profile.recentStories && profile.recentStories.length > 0 ? (
          <section className="card pad profile-stories">
            <h2 className="h-section">{t('publicProfile.recent')}</h2>
            {profile.recentStories.map((story) => (
              <div key={story.id} className="profile-story">
                <h3>{story.title}</h3>
                <p className="muted small">{story.category ?? t('publicProfile.storyFallback')}</p>
                {story.opening?.content ? <p className="post-text clamp">{story.opening.content}</p> : null}
              </div>
            ))}
          </section>
        ) : null}

        <p className="muted" style={{ display: 'flex', gap: 6, marginTop: 14, fontSize: 12, lineHeight: 1.5 }}>
          <Icon name="lock" /> {t('publicProfile.privacyNote')}
        </p>
        </section>
      </ProfileAccessGuard>
    </ProfileShell>
  );
}
