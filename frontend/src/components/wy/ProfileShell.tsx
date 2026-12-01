'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { API_URL } from '@/lib/api';
import { authFetch, ensureAccessToken, logout as endSession } from '@/lib/auth';
import type { CharacterSummary } from '@/components/feed/types';
import WyFrame, { type WyRoute } from './Shell';
import RightRail from './RightRail';
import JoinPrompt from './JoinPrompt';
import { Sheet, type SheetRow } from './Overlays';
import StoryViewer from './StoryViewer';
import { unreadNotificationsCount } from '@/lib/notifications';

function initialsOf(name?: string | null) {
  if (!name) return '?';
  return name.trim().slice(0, 2).toUpperCase();
}

/**
 * Envuelve contenido de servidor (como un perfil público) con el marco de la
 * app: barra superior, navegación lateral, rail derecho y cuenta. El contenido
 * se renderiza en el servidor y se pasa como `children`.
 *
 * Para invitados se usa un marco público: sin navegación autenticada ni rail
 * personal, con una invitación a crear cuenta o iniciar sesión.
 */
export default function ProfileShell({
  children,
  className,
  publicPage = false,
}: {
  children: ReactNode;
  className?: string;
  /** Página pública (perfil): el marco arranca sin navegación autenticada. */
  publicPage?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  // En páginas públicas no se enseña el rail personal hasta saber si hay sesión.
  const [session, setSession] = useState<'checking' | 'guest' | 'member'>(
    publicPage ? 'checking' : 'member',
  );
  const [character, setCharacter] = useState<CharacterSummary | null>(null);
  const [sheet, setSheet] = useState<{ title: string; rows: SheetRow[] } | null>(null);
  const [toast, setToast] = useState('');
  const [summaryHidden, setSummaryHidden] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [reader, setReader] = useState<{ id: string; title: string } | null>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast((current) => (current === message ? '' : current)), 2400);
  }, []);

  useEffect(() => {
    void (async () => {
      // La página es pública: sin sesión no se pide nada privado.
      if (!(await ensureAccessToken())) {
        setSession('guest');
        return;
      }

      setSession('member');

      try {
        const res = await authFetch(`${API_URL}/characters/me`);
        if (res.ok) setCharacter(await res.json());
      } catch {
        /* la barra se muestra sin avatar */
      }

      void unreadNotificationsCount().then((result) => {
        if (result.status === 'ok') setUnreadCount(result.data.count);
      });
    })();
  }, []);

  const logout = useCallback(async () => {
    await endSession();
    router.push('/login');
  }, [router]);

  const openAccount = () => {
    setSheet({
      title: 'Tu cuenta',
      rows: [
        { label: 'Ir al Feed', icon: 'home', onClick: () => router.push('/feed') },
        { label: 'Mis relatos', icon: 'book', onClick: () => router.push('/mis-relatos') },
        { label: 'Lo que sigo', icon: 'users', onClick: () => router.push('/siguiendo') },
        { label: 'Editar perfil', icon: 'edit', onClick: () => router.push('/perfil/editar') },
        { label: 'Mis reportes', icon: 'flag', onClick: () => router.push('/mis-reportes') },
        { label: 'Ayuda y soporte', icon: 'mail', onClick: () => router.push('/soporte') },
        { label: 'Configuración de la cuenta', icon: 'settings', onClick: () => router.push('/cuenta/configuracion') },
        { label: 'Cerrar sesión', icon: 'user', danger: true, onClick: () => void logout() },
      ],
    });
  };

  const navigate = (route: WyRoute) => {
    switch (route) {
      case 'home':
        router.push('/feed');
        break;
      case 'explore':
        router.push('/explorar');
        break;
      case 'my-stories':
        router.push('/mis-relatos');
        break;
      case 'following':
        router.push('/siguiendo');
        break;
      case 'profile':
        router.push('/cuenta');
        break;
      case 'mood':
        router.push('/mi-diario');
        break;
      case 'pulso':
        router.push('/pulso');
        break;
      case 'tree':
        router.push('/mi-arbol');
        break;
      case 'notifications':
        router.push('/notificaciones');
        break;
      case 'character':
        break;
      case 'help':
        router.push('/ayuda');
        break;
      default:
        notify('Esta sección llega con los próximos módulos.');
    }
  };

  const isMember = publicPage ? session === 'member' : session !== 'guest';

  return (
    <WyFrame
      characterInitials={initialsOf(character?.name)}
      avatarUrl={character?.avatarUrl}
      activeRoute="character"
      className={className}
      onNavigate={navigate}
      onOpenAccount={isMember ? openAccount : undefined}
      toast={toast}
      unreadNotifications={isMember ? unreadCount : 0}
      publicView={!isMember}
      showAccess={publicPage && session === 'guest'}
      overlay={
        reader ? (
          <StoryViewer storyId={reader.id} title={reader.title} onClose={() => setReader(null)} />
        ) : null
      }
      sheet={sheet ? <Sheet title={sheet.title} rows={sheet.rows} onClose={() => setSheet(null)} /> : null}
      rightRail={
        isMember ? (
          <RightRail
            summaryHidden={summaryHidden}
            onToggleSummary={() => setSummaryHidden((value) => !value)}
            onMood={() => router.push('/mi-estado')}
          />
        ) : null
      }
    >
      {session === 'guest' ? (
        <JoinPrompt
          variant="card"
          returnTo={pathname || '/'}
          reason="Crea tu cuenta para acompañar a esta persona"
        />
      ) : null}
      {children}
    </WyFrame>
  );
}
