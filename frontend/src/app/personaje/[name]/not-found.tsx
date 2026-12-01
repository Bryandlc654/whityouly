import Link from 'next/link';
import Icon from '@/components/wy/Icon';
import ProfileShell from '@/components/wy/ProfileShell';

export default function ProfileNotFound() {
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
