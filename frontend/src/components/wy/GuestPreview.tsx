'use client';

import { useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import WyFrame, { type WyRoute } from './Shell';
import GuestInvite from './GuestInvite';
import JoinPrompt from './JoinPrompt';
import Icon from './Icon';
import { useI18n } from '@/components/providers/I18nProvider';

interface GuestPreviewProps {
  activeRoute: WyRoute;
  title: string;
  copy: string;
  muted: string;
  /** Navegación propia de Mi espacio (Mi diario, Mis emociones, etc.). */
  top?: ReactNode;
  children?: ReactNode;
  returnTo?: string;
}

/**
 * Vista de visitante de las páginas privadas, como en la demo live: mantiene
 * el marco público con raíles y barra inferior, explica qué habrá ahí y pide
 * crear cuenta sin consultar datos privados.
 */
export default function GuestPreview({
  activeRoute,
  title,
  copy,
  muted,
  top,
  children,
  returnTo = '/',
}: GuestPreviewProps) {
  const router = useRouter();
  const { t } = useI18n();
  const [joinReason, setJoinReason] = useState<string | null>(null);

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
      case 'mood':
        router.push('/mi-diario');
        break;
      case 'profile':
        router.push('/cuenta');
        break;
      case 'notifications':
        router.push('/notificaciones');
        break;
      case 'pulso':
        router.push('/pulso');
        break;
      case 'tree':
        router.push('/mi-arbol');
        break;
      case 'help':
        router.push('/ayuda');
        break;
      default:
        setJoinReason(t('join.generalTitle'));
    }
  };

  return (
    <WyFrame
      characterInitials=""
      activeRoute={activeRoute}
      className="feed-home"
      guestShell
      onNavigate={navigate}
      toast=""
      publicView
      showAccess
      onJoin={() => setJoinReason(t('join.generalTitle'))}
      onCreate={() => setJoinReason(t('join.generalTitle'))}
      overlay={
        joinReason ? (
          <JoinPrompt returnTo={returnTo} reason={joinReason} onClose={() => setJoinReason(null)} />
        ) : null
      }
      rightRail={<GuestInvite onJoin={() => setJoinReason(t('join.generalTitle'))} />}
    >
      <section className="screen guest-preview">
        {top}
        <div className="guest-preview-heading">
          <span className="guest-view-label">
            <Icon name="eye" /> {t('myStories.guest.label')}
          </span>
          <h1>{title}</h1>
          <p>{copy}</p>
          <p className="muted">{muted}</p>
        </div>
        {children}
        <div className="guest-preview-lock">
          <Icon name="lock" />
          <p>{t('myStories.guest.empty')}</p>
          <button
            className="primary"
            type="button"
            onClick={() => setJoinReason(t('join.generalTitle'))}
          >
            {t('join.createAccount')}
          </button>
        </div>
      </section>
    </WyFrame>
  );
}
