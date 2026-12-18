'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { API_URL } from '@/lib/api';
import { ensureAccessToken, authFetch, logout as endSession, tokenStorage } from '@/lib/auth';
import type { CharacterSummary } from '@/components/feed/types';
import Icon from '@/components/wy/Icon';
import RightRail from '@/components/wy/RightRail';
import GuestPreview from '@/components/wy/GuestPreview';
import WyFrame, { type WyRoute } from '@/components/wy/Shell';
import { Sheet, type SheetRow } from '@/components/wy/Overlays';
import PageSkeleton, { SkeletonList } from '@/components/wy/PageSkeleton';
import { useI18n } from '@/components/providers/I18nProvider';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  NOTIFICATIONS_UPDATED_EVENT,
  type NotificationItem,
} from '@/lib/notifications';
import { describeNotification, notificationTime, IMPORTANT_NOTIFICATION_TYPES } from '@/components/wy/notificationText';
import { subscribeToNotifications } from '@/lib/notificationStream';

/** Tamaño de página del listado de avisos. */
const PAGE_SIZE = 20;

function initialsOf(name?: string | null) {
  if (!name) return '?';
  return name.trim().slice(0, 2).toUpperCase();
}

export default function NotificationsPage() {
  const router = useRouter();
  const { t, language } = useI18n();
  const [character, setCharacter] = useState<CharacterSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [guest, setGuest] = useState(false);
  const [authorized, setAuthorized] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  // Arranca en true para no enseñar el estado vacío antes de la primera carga.
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [sheet, setSheet] = useState<{ title: string; rows: SheetRow[] } | null>(null);
  const [toast, setToast] = useState('');
  const [summaryHidden, setSummaryHidden] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2400);
  }, []);

  // Mantiene sincronizada la campana de la barra superior con esta vista.
  const syncBell = useCallback((count: number) => {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent(NOTIFICATIONS_UPDATED_EVENT, { detail: { unreadCount: count } }),
    );
  }, []);

  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  useEffect(() => {
    const verify = async () => {
      if (!(await ensureAccessToken())) {
        setGuest(true);
        setLoading(false);
        return;
      }

      try {
        const res = await authFetch(`${API_URL}/characters/me`);
        if (res.status === 401) {
          tokenStorage.clear();
          setGuest(true);
          return;
        }
        if (res.status === 404) {
          router.replace('/onboarding');
          return;
        }
        if (res.ok) {
          setCharacter(await res.json());
          setAuthorized(true);
        }
      } catch (err) {
        console.error('Error verificando sesión', err);
      } finally {
        setLoading(false);
      }
    };

    void verify();
  }, [router]);

  const loadFirstPage = useCallback(async () => {
    setListLoading(true);
    setListError('');

    const result = await listNotifications({ limit: PAGE_SIZE });
    setListLoading(false);

    if (result.status !== 'ok') {
      setListError(result.message);
      return;
    }

    setItems(result.data.items);
    setNextCursor(result.data.nextCursor);
    setUnreadCount(result.data.unreadCount);
    syncBell(result.data.unreadCount);
  }, [syncBell]);

  useEffect(() => {
    if (authorized) void loadFirstPage();
  }, [authorized, loadFirstPage]);

  // Si llega un aviso mientras la bandeja está abierta, se refleja al momento.
  useEffect(() => {
    if (!authorized) return;
    return subscribeToNotifications(() => {
      void loadFirstPage();
    });
  }, [authorized, loadFirstPage]);

  const loadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    const result = await listNotifications({ cursor: nextCursor, limit: PAGE_SIZE });
    setLoadingMore(false);

    if (result.status !== 'ok') {
      notify(result.message);
      return;
    }

    setItems((prev) => [...prev, ...result.data.items]);
    setNextCursor(result.data.nextCursor);
    setUnreadCount(result.data.unreadCount);
  };

  const logout = useCallback(async () => {
    if (await endSession()) {
      router.push('/login');

    }
  }, [router]);

  const openAccount = () => {
    setSheet({
      title: t('nav.account'),
      rows: [
        { label: t('accountMenu.goToFeed'), icon: 'home', onClick: () => router.push('/feed') },
        { label: t('nav.myStories'), icon: 'book', onClick: () => router.push('/mis-relatos') },
        { label: t('accountMenu.editProfile'), icon: 'edit', onClick: () => router.push('/perfil/editar') },
        { label: t('accountMenu.myReports'), icon: 'flag', onClick: () => router.push('/mis-reportes') },
        { label: t('accountMenu.helpSupport'), icon: 'mail', onClick: () => router.push('/soporte') },
        {
          label: t('nav.settings'),
          icon: 'settings',
          onClick: () => router.push('/cuenta/configuracion'),
        },
        { label: t('nav.logout'), icon: 'user', danger: true, onClick: () => void logout() },
      ],
    });
  };

  const navigate = (route: WyRoute) => {
    switch (route) {
      case 'home':
        router.push('/feed');
        break;
      case 'my-stories':
        router.push('/mis-relatos');
        break;
      case 'profile':
        router.push('/cuenta');
        break;
      case 'following':
        router.push('/siguiendo');
        break;
      case 'explore':
        router.push('/explorar');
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
      case 'help':
        router.push('/ayuda');
        break;
      case 'notifications':
        break;
      default:
        notify(t('common.comingSoon'));
    }
  };

  const markAllRead = async () => {
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    const result = await markAllNotificationsRead();
    setMarkingAll(false);

    if (result.status !== 'ok') {
      notify(result.message);
      return;
    }

    setItems((prev) => prev.map((item) => ({ ...item, status: 'READ' as const })));
    setUnreadCount(0);
    syncBell(0);
    notify(t('notif.markedAll'));
  };

  const targetFor = (item: NotificationItem): string | null => {
    if (item.entityType === 'STORY' && item.entityId) {
      return `/relato/${encodeURIComponent(item.entityId)}`;
    }
    if (item.entityType === 'CHARACTER' && item.actor) {
      return `/personaje/${encodeURIComponent(item.actor.name)}`;
    }
    return null;
  };

  const openItem = async (item: NotificationItem) => {
    if (item.status === 'UNREAD') {
      // Optimista: el aviso se marca al instante; si falla se restaura.
      const nextUnread = Math.max(0, unreadCount - 1);
      setItems((prev) =>
        prev.map((row) => (row.id === item.id ? { ...row, status: 'READ' as const } : row)),
      );
      setUnreadCount(nextUnread);
      syncBell(nextUnread);

      const result = await markNotificationRead(item.id);
      if (result.status !== 'ok') {
        setItems((prev) =>
          prev.map((row) => (row.id === item.id ? { ...row, status: 'UNREAD' as const } : row)),
        );
        setUnreadCount(unreadCount);
        syncBell(unreadCount);
        notify(result.message);
        return;
      }
    }

    const target = targetFor(item);
    if (target) router.push(target);
  };

  const renderRows = (group: 'important' | 'activity') => {
    const rows = items.filter((item) =>
      group === 'important'
        ? IMPORTANT_NOTIFICATION_TYPES.has(item.type)
        : !IMPORTANT_NOTIFICATION_TYPES.has(item.type),
    );

    if (rows.length === 0) return null;

    return rows.map((item) => {
      const { icon, text } = describeNotification(item, t);
      const isUnread = item.status === 'UNREAD';
      return (
        <button
          key={item.id}
          className={`notification card notification-link${isUnread ? ' unread' : ''}`}
          type="button"
          onClick={() => void openItem(item)}
        >
          <span className="notification-icon">
            <Icon name={icon} />
          </span>
          <span>
            <b>{text}</b>
            <small>
              {isUnread ? t('notif.new') : t('notif.read')} · {notificationTime(item.createdAt, t, language)}
            </small>
          </span>
          <Icon name="chevron" />
        </button>
      );
    });
  };

  const hasImportant = items.some((item) => IMPORTANT_NOTIFICATION_TYPES.has(item.type));
  const hasActivity = items.some((item) => !IMPORTANT_NOTIFICATION_TYPES.has(item.type));
  const showEmpty = !listLoading && !listError && items.length === 0;

  if (guest) {
    return (
      <GuestPreview
        activeRoute="notifications"
        title={t('guestPreview.notifications.title')}
        copy={t('guestPreview.notifications.copy')}
        muted={t('guestPreview.notifications.muted')}
        returnTo="/notificaciones"
      />
    );
  }

  if (loading || !authorized) {
    return (
      <PageSkeleton variant="list" />
    );
  }

  return (
    <WyFrame
      characterInitials={initialsOf(character?.name)}
      avatarUrl={character?.avatarUrl}
      activeRoute="notifications"
      className="feed-home"
      onNavigate={navigate}
      onOpenAccount={openAccount}
      toast={toast}
      unreadNotifications={unreadCount}
      sheet={sheet ? <Sheet title={sheet.title} rows={sheet.rows} onClose={() => setSheet(null)} /> : null}
      rightRail={
        <RightRail
          summaryHidden={summaryHidden}
          onToggleSummary={() => setSummaryHidden((value) => !value)}
          onMood={() => router.push('/mi-estado')}
        />
      }
    >
      <section className="screen">
        <div className="screen-heading">
          <div>
            <h1>{t('notif.title')}</h1>
            <p>{t('notif.subtitle')}</p>
          </div>
          <button
            className="text-link"
            type="button"
            onClick={() => void markAllRead()}
            disabled={markingAll || unreadCount === 0}
          >
            {t('notif.markAll')}
          </button>
        </div>

        {unreadCount > 0 ? (
          <p className="muted small" role="status">{t('notif.unread', { count: unreadCount })}</p>
        ) : null}

        {listLoading && items.length === 0 ? <SkeletonList count={3} /> : null}

        {!listLoading && listError && items.length === 0 ? (
          <div className="auth-error" role="alert">
            {listError}
            <button
              className="text-link"
              type="button"
              onClick={() => void loadFirstPage()}
              style={{ marginLeft: 8 }}
            >
              {t('common.retry')}
            </button>
          </div>
        ) : null}

        {listError && items.length > 0 ? (
          <div className="auth-error" role="alert">{listError}</div>
        ) : null}

        {showEmpty ? (
          <section className="empty-state card">
            <span>
              <Icon name="bell" />
            </span>
            <h2>{t('notif.emptyTitle')}</h2>
            <p>{t('notif.emptyCopy')}</p>
            <button className="secondary" type="button" onClick={() => router.push('/explorar')}>
              {t('feed.empty.cta')}
            </button>
          </section>
        ) : null}

        {hasImportant ? (
          <>
            <h2 className="notice-section-title">{t('notif.groupImportant')}</h2>
            {renderRows('important')}
          </>
        ) : null}

        {hasActivity ? (
          <>
            <h2 className="notice-section-title">{t('notif.groupActivity')}</h2>
            {renderRows('activity')}
          </>
        ) : null}

        {nextCursor ? (
          <button
            className="secondary"
            type="button"
            onClick={() => void loadMore()}
            disabled={loadingMore}
          >
            {loadingMore ? t('common.loading') : t('notif.loadMore')}
          </button>
        ) : null}

        <p className="private-line">
          <Icon name="lock" /> {t('notif.private')}
        </p>
      </section>
    </WyFrame>
  );
}
