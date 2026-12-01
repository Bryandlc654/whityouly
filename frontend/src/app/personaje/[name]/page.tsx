import Link from 'next/link';
import type { Metadata } from 'next';
import { fetchPublicProfile, formatJoinDate } from '@/lib/characters';
import Avatar from '@/components/wy/Avatar';
import Icon from '@/components/wy/Icon';
import ProfileShell from '@/components/wy/ProfileShell';
import ProfileAccessGuard from '@/components/profile/ProfileAccessGuard';

interface PageProps {
  params: Promise<{ name: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { name } = await params;
  const result = await fetchPublicProfile(name);

  if (result.status === 'found') {
    const { profile } = result;

    return {
      title: `${profile.name} — Whityouly`,
      description:
        profile.tagline ?? (profile.bio ? profile.bio.slice(0, 160) : `El perfil público de ${profile.name}.`),
    };
  }

  // Un fallo de la API no se indexa como "no existe": un título neutro evita
  // que un 429 puntual deje un perfil inexistente en los buscadores.
  return {
    title: result.status === 'missing' ? 'Perfil no encontrado — Whityouly' : 'Perfil — Whityouly',
    // Perfiles privados o inexistentes no deben indexarse.
    robots: result.status === 'missing' ? { index: false, follow: false } : undefined,
  };
}

export default async function PublicProfilePage({ params }: PageProps) {
  const { name } = await params;
  const result = await fetchPublicProfile(name);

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
            <h1>Este perfil es privado o no existe</h1>
            <p className="auth-note">
              Puede que el seudónimo no exista o que su propietario haya decidido mantenerlo en
              privado. Desde Explorar puedes encontrar otros relatos y personas.
            </p>
            <Link
              href="/explorar"
              className="primary"
              style={{ display: 'grid', placeItems: 'center', textDecoration: 'none' }}
            >
              Volver a Explorar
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
            <h1>No se pudo cargar el perfil</h1>
            <p className="auth-note">
              Whityouly no respondió a tiempo. El perfil puede seguir existiendo: inténtalo de nuevo
              en un momento.
            </p>
            <a
              href={`/personaje/${encodeURIComponent(name)}`}
              className="primary"
              style={{ display: 'grid', placeItems: 'center', textDecoration: 'none' }}
            >
              Reintentar
            </a>
          </div>
        </section>
      </ProfileShell>
    );
  }

  const profile = result.profile;
  const joinDate = formatJoinDate(profile.createdAt);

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
              alt={`Avatar de ${profile.name}`}
            />
            <div className="profile-copy">
              <span className="privacy-badge">
                <Icon name="shield" /> Perfil seudónimo
              </span>
              <h1>{profile.name}</h1>
              <p>
                {profile.tagline ?? 'Seudónimo público'}
                {joinDate ? ` · En Withyouly desde ${joinDate}` : ''}
              </p>
            </div>
          </div>

          <p className="profile-bio">
            {profile.bio ?? 'Este personaje todavía no ha escrito su biografía.'}
          </p>

          {profile.interests.length > 0 ? (
            <div className="post-tags" style={{ marginTop: 14 }} aria-label="Intereses">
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
              aria-label={`Ver los seguidores de ${profile.name}`}
            >
              <b>{profile.stats.followers}</b>
              <span>Seguidores</span>
            </Link>
            {profile.showFollowing ? (
              <Link
                href={`/seguidores/${encodeURIComponent(profile.name)}?tab=following`}
                className="profile-stat"
                aria-label={`Ver a quién sigue ${profile.name}`}
              >
                <b>{profile.stats.following}</b>
                <span>Siguiendo</span>
              </Link>
            ) : (
              <div className="profile-stat is-static">
                <b>{profile.stats.following}</b>
                <span>Siguiendo</span>
              </div>
            )}
            <div className="profile-stat is-static">
              <b>{profile.stats.companionshipsReceived}</b>
              <span>Estoy contigo</span>
            </div>
            <div className="profile-stat is-static">
              <b>{profile.stats.stories}</b>
              <span>Relatos</span>
            </div>
          </div>
        ) : null}

        <div className="profile-links">
          <Link
            href={`/seguidores/${encodeURIComponent(profile.name)}`}
            className="text-link"
          >
            Ver seguidores
          </Link>
        </div>

        {profile.featuredStories && profile.featuredStories.length > 0 ? (
          <section className="card pad profile-stories">
            <h2 className="h-section">Historias destacadas</h2>
            {profile.featuredStories.map((story) => (
              <div key={story.id} className="profile-story">
                <h3>{story.title}</h3>
                <p className="muted small">{story.category ?? 'Relato'}</p>
                {story.opening?.content ? <p className="post-text clamp">{story.opening.content}</p> : null}
              </div>
            ))}
          </section>
        ) : null}

        {profile.recentStories && profile.recentStories.length > 0 ? (
          <section className="card pad profile-stories">
            <h2 className="h-section">Relatos recientes</h2>
            {profile.recentStories.map((story) => (
              <div key={story.id} className="profile-story">
                <h3>{story.title}</h3>
                <p className="muted small">{story.category ?? 'Relato'}</p>
                {story.opening?.content ? <p className="post-text clamp">{story.opening.content}</p> : null}
              </div>
            ))}
          </section>
        ) : null}

        <p className="muted" style={{ display: 'flex', gap: 6, marginTop: 14, fontSize: 12, lineHeight: 1.5 }}>
          <Icon name="lock" /> En Withyouly se escribe bajo un seudónimo. Nunca se muestra el correo
          ni ningún dato que vincule este perfil con una identidad real.
        </p>
        </section>
      </ProfileAccessGuard>
    </ProfileShell>
  );
}
