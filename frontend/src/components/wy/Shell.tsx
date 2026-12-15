'use client';

import Image from 'next/image';
import { useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import Icon from './Icon';
import type { IconName } from './icons';
import HeaderSearch from './HeaderSearch';
import NotificationsMenu from './NotificationsMenu';
import StoryViewer from './StoryViewer';
import LanguageSwitcher from './LanguageSwitcher';
import ThemeToggle from './ThemeToggle';
import AdminEntry from './AdminEntry';
import { useI18n } from '@/components/providers/I18nProvider';

export type WyRoute =
  | 'home'
  | 'explore'
  | 'my-stories'
  | 'following'
  | 'mood'
  | 'pulso'
  | 'tree'
  | 'profile'
  | 'character'
  | 'help'
  | 'notifications';

const NAV: { labelKey: string; icon: IconName; route: WyRoute }[] = [
  { labelKey: 'nav.home', icon: 'home', route: 'home' },
  { labelKey: 'nav.explore', icon: 'search', route: 'explore' },
  { labelKey: 'nav.myStories', icon: 'book', route: 'my-stories' },
  { labelKey: 'nav.following', icon: 'users', route: 'following' },
  { labelKey: 'nav.mySpace', icon: 'pulse', route: 'mood' },
  { labelKey: 'nav.profile', icon: 'user', route: 'profile' },
];

interface FrameProps {
  characterInitials: string;
  avatarUrl?: string | null;
  activeRoute: WyRoute;
  onNavigate: (route: WyRoute) => void;
  onOpenAccount?: () => void;
  rightRail: ReactNode;
  overlay?: ReactNode;
  sheet?: ReactNode;
  toast?: string;
  unreadNotifications?: number;
  /** Clase extra para variantes visuales acotadas (por ejemplo, feed v42). */
  className?: string;
  /**
   * Marco público (perfiles de invitado): oculta la navegación autenticada,
   * el rail personal y las acciones de cuenta; deja marca, buscador e idioma
   * y muestra un CTA de acceso.
   */
  publicView?: boolean;
  /** Muestra el CTA de acceso en el marco público (solo invitados confirmados). */
  showAccess?: boolean;
  children: ReactNode;
}

function TopBar({
  characterInitials,
  avatarUrl,
  onNavigate,
  onOpenAccount,
  onOpenStory,
  unreadNotifications = 0,
  publicView = false,
  showAccess = publicView,
}: Pick<
  FrameProps,
  'characterInitials' | 'avatarUrl' | 'onNavigate' | 'onOpenAccount' | 'unreadNotifications'
> & { onOpenStory: (storyId: string, title: string) => void; publicView?: boolean; showAccess?: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <button className="brand" type="button" onClick={() => onNavigate('home')} aria-label={t('nav.goHome')}>
          <span className="brand-crop" role="img" aria-label="Withyouly" />
        </button>
        <HeaderSearch onOpenStory={onOpenStory} />
        <div className="top-actions">
          <ThemeToggle syncAccount={!publicView} />
          <LanguageSwitcher short />
          {publicView ? (
            showAccess ? (
              <>
                <button
                  className="icon-btn topbar-public-help"
                  type="button"
                  onClick={() => router.push('/ayuda')}
                  aria-label={t('nav.help')}
                  title={t('nav.help')}
                >
                  <Icon name="help" />
                </button>
                <button
                  className="text-link public-explore"
                  type="button"
                  onClick={() => router.push('/explorar')}
                  aria-label={t('nav.explore')}
                >
                  <span className="public-explore-text">{t('nav.explore')}</span>
                  <Icon name="search" />
                </button>
                <button
                  className="secondary public-login"
                  type="button"
                  onClick={() => router.push('/login')}
                  aria-label={t('auth.login.submit')}
                >
                  <span className="public-login-long">{t('auth.login.submit')}</span>
                  <span className="public-login-short">{t('auth.login.short')}</span>
                </button>
                <button
                  className="primary public-register"
                  type="button"
                  onClick={() => router.push('/register')}
                >
                  {t('auth.login.create')}
                </button>
              </>
            ) : null
          ) : (
            <>
              <AdminEntry />
              <button
                className="icon-btn topbar-help"
                type="button"
                onClick={() => onNavigate('help')}
                aria-label={t('nav.help')}
              >
                <span data-icon="help"><Icon name="help" /></span>
              </button>
              <NotificationsMenu unreadCount={unreadNotifications} />
              <button
                className={avatarUrl ? 'avatar avatar-art avatar-sm avatar-illustrated' : 'avatar avatar-sm'}
                type="button"
                // El avatar abre el menú de cuenta (perfil, configuración, cerrar
                // sesión). Las páginas que no lo ofrecen van directo al perfil.
                onClick={() => (onOpenAccount ? onOpenAccount() : onNavigate('profile'))}
                aria-label={onOpenAccount ? t('nav.account') : t('nav.myProfile')}
                aria-haspopup={onOpenAccount ? 'menu' : undefined}
              >
                {avatarUrl ? (
                  <Image src={avatarUrl} alt="" width={96} height={96} unoptimized draggable={false} />
                ) : (
                  characterInitials
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

function LeftRail({
  activeRoute,
  onNavigate,
}: Pick<FrameProps, 'activeRoute' | 'onNavigate'>) {
  const { t } = useI18n();
  return (
    <aside className="left-rail" aria-label={t('nav.mainSection')}>
      <nav className="side-nav">
        {NAV.map((item) => (
          <button
            key={item.route}
            type="button"
            className={activeRoute === item.route ? 'active' : undefined}
            aria-current={activeRoute === item.route ? 'page' : undefined}
            onClick={() => onNavigate(item.route)}
          >
            <span data-icon={item.icon}><Icon name={item.icon} /></span>
            <b>{t(item.labelKey)}</b>
          </button>
        ))}
      </nav>
      <div className="safety-note">
        <span data-icon="shield">
          <Icon name="shield" />
        </span>
        <div>
          <b>{t('safety.title')}</b>
          <small>{t('safety.copy')}</small>
        </div>
        <button type="button" onClick={() => onNavigate('help')}>
          {t('safety.cta')}
        </button>
      </div>
    </aside>
  );
}

function BottomNav({
  activeRoute,
  onNavigate,
}: Pick<FrameProps, 'activeRoute' | 'onNavigate'>) {
  const { t } = useI18n();
  const router = useRouter();
  return (
    <nav className="bottom-nav" aria-label={t('nav.mobileSection')}>
      <button
        type="button"
        className={activeRoute === 'home' ? 'active' : undefined}
        onClick={() => onNavigate('home')}
      >
        <span data-icon="home"><Icon name="home" /></span>
        <small>{t('nav.home')}</small>
      </button>
      <button
        type="button"
        className={activeRoute === 'explore' ? 'active' : undefined}
        onClick={() => onNavigate('explore')}
      >
        <span data-icon="search"><Icon name="search" /></span>
        <small>{t('nav.explore')}</small>
      </button>
      <button className="create-fab" type="button" onClick={() => router.push('/crear')} aria-label={t('nav.create')}>
        <span data-icon="plus"><Icon name="plus" /></span>
      </button>
      <button
        type="button"
        className={activeRoute === 'mood' ? 'active' : undefined}
        onClick={() => onNavigate('mood')}
      >
        <span data-icon="pulse"><Icon name="pulse" /></span>
        <small>{t('nav.mySpace')}</small>
      </button>
      <button
        type="button"
        className={activeRoute === 'profile' ? 'active' : undefined}
        onClick={() => onNavigate('profile')}
      >
        <span data-icon="user"><Icon name="user" /></span>
        <small>{t('nav.profile')}</small>
      </button>
    </nav>
  );
}

export default function WyFrame({
  characterInitials,
  avatarUrl,
  activeRoute,
  onNavigate,
  onOpenAccount,
  rightRail,
  overlay,
  sheet,
  toast,
  unreadNotifications = 0,
  className,
  publicView = false,
  showAccess = publicView,
  children,
}: FrameProps) {
  const { t } = useI18n();
  const [searchReader, setSearchReader] = useState<{ id: string; title: string } | null>(null);

  return (
    <div className={`wy feed-reference${className ? ` ${className}` : ''}`}>
      <TopBar
        characterInitials={characterInitials}
        avatarUrl={avatarUrl}
        onNavigate={onNavigate}
        onOpenAccount={onOpenAccount}
        onOpenStory={(storyId, title) => setSearchReader({ id: storyId, title })}
        unreadNotifications={unreadNotifications}
        publicView={publicView}
        showAccess={showAccess}
      />
      <div className={`app-shell${publicView ? ' public-shell' : ''}`}>
        {publicView ? null : <LeftRail activeRoute={activeRoute} onNavigate={onNavigate} />}
        <main className="main-content" id="main">
          {children}
        </main>
        {publicView ? null : (
          <aside className="right-rail" aria-label={t('nav.complementary')}>
            {rightRail}
          </aside>
        )}
      </div>
      {publicView ? null : <BottomNav activeRoute={activeRoute} onNavigate={onNavigate} />}
      {searchReader ? (
        <div className="modal-layer">
          <StoryViewer
            storyId={searchReader.id}
            title={searchReader.title}
            onClose={() => setSearchReader(null)}
          />
        </div>
      ) : null}
      {overlay ? <div className="modal-layer">{overlay}</div> : null}
      {sheet ? <div className="sheet-layer">{sheet}</div> : null}
      <div className={`toast ${toast ? 'show' : ''}`} role="status">
        {toast}
      </div>
    </div>
  );
}
