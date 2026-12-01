'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { useRouter } from 'next/navigation';
import { API_URL } from '@/lib/api';
import { authFetch, ensureAccessToken, logout as endSession, tokenStorage } from '@/lib/auth';
import type { CharacterSummary } from '@/components/feed/types';
import Avatar from '@/components/wy/Avatar';
import Icon from '@/components/wy/Icon';
import PostCard from '@/components/wy/PostCard';
import CommentsPanel from '@/components/wy/CommentsPanel';
import ShareStoryModal, { type ShareStoryData } from '@/components/wy/ShareStoryModal';
import RightRail from '@/components/wy/RightRail';
import MoodModal from '@/components/wy/MoodModal';
import WyFrame, { type WyRoute } from '@/components/wy/Shell';
import { Sheet, type SheetRow } from '@/components/wy/Overlays';
import StoryViewer from '@/components/wy/StoryViewer';
import HowToStartModal from '@/components/wy/HowToStartModal';
import StartGuideModal from '@/components/wy/StartGuideModal';
import { followCharacter, listFollowing, unfollowCharacter, whatIFollow } from '@/lib/follows';
import {
  followStory,
  listSupportedStoryIds,
  supportStory,
  unfollowStory,
  unsupportStory,
} from '@/lib/interactions';
import { saveStory, unsaveStory } from '@/lib/bookmarks';
import { saveAuthorPreference } from '@/lib/contentPreferences';
import { getFeed, pauseStoryComments, reportStory, resumeStoryComments, type FollowingStory } from '@/lib/stories';
import { REPORT_REASONS, REPORT_REASON_LABELS, type ReportReason } from '@/lib/moderation';
import { unreadNotificationsCount } from '@/lib/notifications';
import type { FeedStory } from '@/components/wy/feedData';
import { createEmotionalLog, daypartToLoggedAt, getEmotionalTodayStatus } from '@/lib/emotionalMap';
import { useI18n } from '@/components/providers/I18nProvider';
import PageSkeleton, { SkeletonList } from '@/components/wy/PageSkeleton';
import StoryMetaModal, { type EditableStory } from '@/components/wy/StoryMetaModal';

/** Ventana en la que un personaje cuenta como nuevo para la guía de publicación. */
const NEW_CHARACTER_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

interface FeedEntry extends FeedStory {
  isOwn: boolean;
  status?: 'DRAFT' | 'PUBLISHED';
  mediaUrl?: string | null;
  audioUrl?: string | null;
}

function initialsOf(name?: string | null) {
  if (!name) return '?';
  return name.trim().slice(0, 2).toUpperCase();
}

// Accesos rápidos de «¿Cómo estás ahora?» con ilustraciones propias (public/assets/moods).
// Solo cinco en la tarjeta; el resto se elige en el modal (MoodModal muestra todas).
const QUICK_MOODS = [
  { key: 'alegria', name: 'Alegría', image: '/assets/moods/alegria.webp', color: '#F4B942' },
  { key: 'calma', name: 'Calma', image: '/assets/moods/calma.webp', color: '#42B8A8' },
  { key: 'tristeza', name: 'Tristeza', image: '/assets/moods/tristeza.webp', color: '#5B84C4' },
  { key: 'ansiedad', name: 'Ansiedad', image: '/assets/moods/ansiedad.webp', color: '#8B6CCF' },
  { key: 'cansancio', name: 'Cansancio', image: '/assets/moods/cansancio.webp', color: '#B08B68' },
] as const;

function relativeTime(value: string): string {
  // Mismo estilo que los relatos de ejemplo de v58: «Hace 18 minutos», «Hace 4 días».
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return '';
  const unit = (n: number, one: string, many: string) => `Hace ${n} ${n === 1 ? one : many}`;
  const minutes = Math.max(0, Math.round((Date.now() - time) / 60_000));
  if (minutes < 1) return 'Ahora mismo';
  if (minutes < 60) return unit(minutes, 'minuto', 'minutos');
  const hours = Math.round(minutes / 60);
  if (hours < 24) return unit(hours, 'hora', 'horas');
  const days = Math.round(hours / 24);
  if (days < 7) return unit(days, 'día', 'días');
  const weeks = Math.round(days / 7);
  if (days < 30) return unit(weeks, 'semana', 'semanas');
  const months = Math.round(days / 30);
  if (months < 12) return unit(months, 'mes', 'meses');
  return unit(Math.round(days / 365), 'año', 'años');
}

function toEntry(story: FollowingStory, authorName: string, preferredLanguage: string): FeedEntry {
  const isOwn = story.author.name === authorName;
  return {
    id: story.id,
    author: story.author.name,
    initials: initialsOf(story.author.name),
    time: relativeTime(story.createdAt),
    category: story.categories[0] ?? 'Relato',
    updateKind:
      story.opening?.updateKind ??
      (story.stageCount > 1 ? `Evolución · ${story.stageCount} etapas` : 'Relato'),
    updateDate: relativeTime(story.updatedAt),
    updateText: '',
    title: story.title,
    text: story.opening?.content ?? '',
    language: story.language,
    countryCode: story.countryCode,
    visualCardTheme: story.visualCardTheme,
    contentWarning: story.contentWarning,
    musicLabel: story.musicLabel,
    externalShare: story.externalShare,
    guestReadable: story.guestReadable,
    transcript: story.opening?.transcript ?? null,
    translation:
      preferredLanguage && preferredLanguage !== story.language
        ? story.translations?.[preferredLanguage] ?? null
        : null,
    support: story.supportCount,
    comments: story.commentCount,
    stageCount: story.stageCount,
    mediaUrl: story.opening?.mediaUrl ?? null,
    audioUrl: story.opening?.audioUrl ?? null,
    isOwn,
    ...(isOwn ? { status: 'PUBLISHED' as const } : {}),
  };
}

export default function FeedPage() {
  const router = useRouter();
  const { t, language } = useI18n();
  const [loading, setLoading] = useState(true);
  const [character, setCharacter] = useState<CharacterSummary | null>(null);

  const [feedItems, setFeedItems] = useState<FollowingStory[] | null>(null);
  const [feedLoading, setFeedLoading] = useState(false);
  const [feedError, setFeedError] = useState('');

  const [followedAuthors, setFollowedAuthors] = useState<Set<string>>(new Set());
  const [supported, setSupported] = useState<Set<string>>(new Set());
  const [supportCounts, setSupportCounts] = useState<Record<string, number>>({});
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [followStories, setFollowStories] = useState<Set<string>>(new Set());

  const [reader, setReader] = useState<{ id: string; title: string } | null>(null);
  const [commentsFor, setCommentsFor] = useState<{ id: string; title: string; author: string; accompaniment: string | null } | null>(null);
  const [shareStory, setShareStory] = useState<ShareStoryData | null>(null);
  const [moodOpen, setMoodOpen] = useState(false);
  const [moodName, setMoodName] = useState('Esperanza');
  const [moodValue, setMoodValue] = useState(7);
  const [moodNote, setMoodNote] = useState('');
  const [moodDaypart, setMoodDaypart] = useState('Ahora');
  const [moodSaving, setMoodSaving] = useState(false);
  const [moodError, setMoodError] = useState('');
  const [moodRegisteredToday, setMoodRegisteredToday] = useState<boolean | null>(null);
  const [introOpen, setIntroOpen] = useState(false);
  const [introMode, setIntroMode] = useState<'choices' | 'guide'>('choices');

  const [sheet, setSheet] = useState<{ title: string; rows: SheetRow[] } | null>(null);
  const [metaStory, setMetaStory] = useState<EditableStory | null>(null);
  const [toast, setToast] = useState('');
  const [feedTab, setFeedTab] = useState<'for-you' | 'following'>('for-you');
  const [summaryHidden, setSummaryHidden] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2400);
  }, []);

  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  useEffect(() => {
    const verifySession = async () => {
      const token = await ensureAccessToken();

      if (!token) {
        router.replace('/login');
        return;
      }

      try {
        const res = await authFetch(`${API_URL}/characters/me`);

        if (res.status === 401) {
          tokenStorage.clear();
          router.push('/login');
          return;
        }

        // Sin personaje no hay feed posible: primero se elige el seudónimo.
        if (res.status === 404) {
          router.replace('/onboarding');
          return;
        }

        if (res.ok) {
          const data = await res.json();
          if (data) setCharacter(data);
        }
      } catch (error) {
        console.error('Error verificando sesión', error);
      } finally {
        setLoading(false);
      }
    };

    verifySession();
  }, [router]);

  const loadFeed = useCallback(async (options?: { silent?: boolean }) => {
    if (!options?.silent) setFeedLoading(true);
    setFeedError('');

    const [feed, follows, followedStories, supportedStories, unread] = await Promise.all([
      getFeed(),
      listFollowing(),
      whatIFollow(),
      listSupportedStoryIds(),
      unreadNotificationsCount(),
    ]);

    if (follows.status === 'ok') {
      setFollowedAuthors(new Set(follows.data.items.map((item) => item.name)));
    }

    if (followedStories.status === 'ok') {
      setFollowStories(new Set(followedStories.data.stories.map((story) => story.id)));
    }

    if (supportedStories.status === 'ok') {
      setSupported(new Set(supportedStories.data.storyIds));
    }

    if (unread.status === 'ok') {
      setUnreadCount(unread.data.count);
    }

    if (feed.status !== 'ok') {
      setFeedError('No se pudo cargar el feed.');
      setFeedItems(null);
      setFeedLoading(false);
      return;
    }

    // La publicación recién creada se muestra primero, aunque el ranking la
    // hubiera colocado después. Luego se limpia el parámetro de la URL.
    const items = [...feed.data.items];
    const publishedId =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('publicado')
        : null;
    if (publishedId) {
      const index = items.findIndex((item) => item.id === publishedId);
      if (index > 0) {
        items.unshift(items.splice(index, 1)[0]);
      }
      if (index >= 0) {
        window.history.replaceState(window.history.state, '', '/feed');
      }
    }

    setFeedItems(items);
    setFeedLoading(false);
  }, []);

  useEffect(() => {
    if (!loading) void loadFeed();
  }, [loading, loadFeed]);

  const loadMoodToday = useCallback(async () => {
    const result = await getEmotionalTodayStatus();
    if (result.status === 'ok') setMoodRegisteredToday(result.data.registered);
  }, []);

  useEffect(() => {
    if (!loading) void loadMoodToday();
  }, [loading, loadMoodToday]);

  // La guía de publicación se abre sola únicamente para personajes recién
  // creados: quien ya usaba Whityouly no debe verla al cambiar de dominio o de
  // navegador (localStorage es por origen). Siempre se puede abrir a mano.
  useEffect(() => {
    if (!character) return;
    const createdAt = character.createdAt ? Date.parse(character.createdAt) : NaN;
    if (Number.isNaN(createdAt) || Date.now() - createdAt > NEW_CHARACTER_WINDOW_MS) return;
    try {
      if (window.localStorage.getItem('withyouly-how-to-start-v58') === 'seen') return;
    } catch {
      return;
    }
    setIntroMode('guide');
    setIntroOpen(true);
  }, [character]);

  // Si la pestaña sigue abierta al cambiar el día, se vuelve a comprobar.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void loadMoodToday();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [loadMoodToday]);

  const logout = useCallback(async () => {
    await endSession();
    router.push('/login');
  }, [router]);

  const openAccount = () => {
    setSheet({
      title: 'Tu cuenta',
      rows: [
        { label: 'Mis relatos', icon: 'book', onClick: () => router.push('/mis-relatos') },
        { label: 'Editar perfil', icon: 'edit', onClick: () => router.push('/perfil/editar') },
        { label: 'Mis reportes', icon: 'flag', onClick: () => router.push('/mis-reportes') },
        { label: 'Ayuda y soporte', icon: 'mail', onClick: () => router.push('/soporte') },
        { label: 'Configuración de la cuenta', icon: 'settings', onClick: () => router.push('/cuenta/configuracion') },
        { label: 'Cerrar sesión', icon: 'user', danger: true, onClick: () => void logout() },
      ],
    });
  };

  const openMood = (name = 'Esperanza') => {
    setMoodName(name);
    setMoodNote('');
    setMoodError('');
    setMoodOpen(true);
  };

  const closeIntro = () => {
    try {
      window.localStorage.setItem('withyouly-how-to-start-v58', 'seen');
    } catch {
      // Sin almacenamiento (modo privado): solo se cierra.
    }
    setIntroOpen(false);
  };

  const openIntro = () => {
    setIntroMode('choices');
    setIntroOpen(true);
  };

  const saveMood = async () => {
    setMoodSaving(true);
    setMoodError('');

    const result = await createEmotionalLog({
      emotion: moodName,
      intensity: moodValue,
      contextNote: moodNote.trim() || undefined,
      loggedAt: daypartToLoggedAt(moodDaypart),
    });

    setMoodSaving(false);

    if (result.status !== 'ok') {
      setMoodError(result.message);
      return;
    }

    setMoodOpen(false);
    setMoodNote('');
    setMoodRegisteredToday(true);
    notify(`${moodName} ${moodValue}/10 guardado de forma privada`);
  };

  const toggleFollowAuthor = async (authorName: string) => {
    const isFollowing = followedAuthors.has(authorName);
    const result = isFollowing ? await unfollowCharacter(authorName) : await followCharacter(authorName);

    if (result.status !== 'ok') {
      notify(result.message);
      return;
    }

    setFollowedAuthors((prev) => {
      const next = new Set(prev);
      if (isFollowing) next.delete(authorName);
      else next.add(authorName);
      return next;
    });
    notify(isFollowing ? `Dejaste de seguir a ${authorName}.` : `Ahora sigues a ${authorName}.`);

    // El algoritmo pondera a los autores seguidos, así que se reordena el feed
    // sin bloquear la vista: los relatos de quien acabas de seguir suben solos.
    void loadFeed({ silent: true });
  };

  const toggleSupport = async (storyId: string) => {
    const active = supported.has(storyId);
    const result = active ? await unsupportStory(storyId) : await supportStory(storyId);

    if (result.status !== 'ok') {
      notify(result.message);
      return;
    }

    setSupported((prev) => {
      const next = new Set(prev);
      if (active) next.delete(storyId);
      else next.add(storyId);
      return next;
    });
    setSupportCounts((prev) => ({ ...prev, [storyId]: result.data.count }));

    if (active) {
      // Al retirar el apoyo se elimina el seguimiento conservador, pero un
      // seguimiento explícito debe permanecer marcado.
      const followed = await whatIFollow();
      if (followed.status === 'ok') {
        setFollowStories(new Set(followed.data.stories.map((story) => story.id)));
      }
    } else {
      // "Estoy contigo" también crea un seguimiento conservador en el backend.
      setFollowStories((prev) => new Set(prev).add(storyId));
    }

    notify(active ? 'Quitaste tu apoyo.' : 'Tu apoyo fue enviado.');
  };

  const toggleFollowStory = async (storyId: string) => {
    const active = followStories.has(storyId);
    const result = active ? await unfollowStory(storyId) : await followStory(storyId);

    if (result.status !== 'ok') {
      notify(result.message);
      return;
    }

    setFollowStories((prev) => {
      const next = new Set(prev);
      if (active) next.delete(storyId);
      else next.add(storyId);
      return next;
    });
    notify(
      active
        ? 'Dejaste de seguir sus actualizaciones.'
        : 'Seguirás las actualizaciones de este relato.',
    );
  };

  const toggleSave = async (storyId: string) => {
    const active = saved.has(storyId);
    const result = active ? await unsaveStory(storyId) : await saveStory(storyId);

    if (result.status !== 'ok') {
      notify(result.message);
      return;
    }

    setSaved((prev) => {
      const next = new Set(prev);
      if (active) next.delete(storyId);
      else next.add(storyId);
      return next;
    });
    notify(active ? 'Relato eliminado de guardados.' : 'Relato guardado en privado.');
  };

  const shareFromId = (storyId: string) => {
    const story = (feedItems ?? []).find((item) => item.id === storyId);
    if (!story) return;
    setShareStory({
      id: story.id,
      title: story.title,
      text: story.opening?.content ?? '',
      author: story.author.name,
      initials: initialsOf(story.author.name),
      category: story.categories[0],
      externalShare: story.externalShare,
      guestReadable: story.guestReadable,
      format: story.opening?.audioUrl
        ? 'Audio con transcripción'
        : story.visualCardTheme
          ? 'Tarjeta visual'
          : 'Relato escrito',
    });
  };
  const openStoryEditor = (storyId: string) => {
    const story = (feedItems ?? []).find((item) => item.id === storyId);
    if (!story) return;

    setSheet(null);
    setMetaStory({
      id: story.id,
      title: story.title,
      // El feed solo contiene relatos públicos.
      visibility: 'PUBLIC',
      categories: story.categories,
      emotions: story.emotions,
      tags: story.tags,
      language: story.language,
      countryCode: story.countryCode,
      visualCardTheme: story.visualCardTheme,
      contentWarning: story.contentWarning,
      musicLabel: story.musicLabel,
      externalShare: story.externalShare !== false,
      guestReadable: story.guestReadable !== false,
    });
  };

  const toggleStoryComments = async (storyId: string) => {
    const story = (feedItems ?? []).find((item) => item.id === storyId);
    if (!story) return;

    setSheet(null);
    const result = story.commentsPaused
      ? await resumeStoryComments(storyId)
      : await pauseStoryComments(storyId);

    if (result.status !== 'ok') {
      notify(result.message);
      return;
    }

    setFeedItems((prev) =>
      prev
        ? prev.map((item) =>
            item.id === storyId
              ? { ...item, commentsPaused: result.data.commentsPaused }
              : item,
          )
        : prev,
    );
    notify(
      result.data.commentsPaused ? 'Comentarios pausados.' : 'Comentarios reabiertos.',
    );
  };

  const openPostMenu = (storyId: string) => {
    const story = (feedItems ?? []).find((item) => item.id === storyId);
    const authorName = story?.author.name;
    const isOwn = Boolean(story && authorName === name);

    setSheet({
      title: 'Opciones del relato',
      rows: [
        ...(isOwn
          ? [
              {
                label: 'Editar relato',
                icon: 'edit' as const,
                onClick: () => openStoryEditor(storyId),
              },
              {
                label: story?.commentsPaused ? 'Reabrir comentarios' : 'Pausar comentarios',
                icon: 'message' as const,
                onClick: () => void toggleStoryComments(storyId),
              },
            ]
          : []),
        { label: 'Seguir actualizaciones', icon: 'bell', onClick: () => void toggleFollowStory(storyId) },
        {
          label: saved.has(storyId) ? 'Quitar de guardados' : 'Guardar relato',
          icon: 'bookmark',
          onClick: () => void toggleSave(storyId),
        },
        { label: 'Compartir relato', icon: 'share', onClick: () => shareFromId(storyId) },
        ...(authorName && !isOwn
          ? [
              {
                label: 'Silenciar autor',
                icon: 'eye' as const,
                onClick: () => {
                  void saveAuthorPreference(authorName, 'MUTE').then(() => {
                    notify('Silenciaste a este autor.');
                    void loadFeed();
                  });
                },
              },
              {
                label: 'Ver menos de este autor',
                icon: 'trend' as const,
                onClick: () => {
                  void saveAuthorPreference(authorName, 'LESS').then(() => {
                    notify('Verás menos contenido de este autor.');
                    void loadFeed();
                  });
                },
              },
              {
                label: 'Bloquear autor',
                icon: 'lock' as const,
                danger: true,
                onClick: () => {
                  void saveAuthorPreference(authorName, 'BLOCK').then(() => {
                    notify('Bloqueaste a este autor.');
                    void loadFeed();
                  });
                },
              },
            ]
          : []),
        ...(isOwn
          ? []
          : [
              {
                label: 'Reportar contenido',
                icon: 'flag' as const,
                danger: true,
                onClick: () => openReportMenu(storyId),
              },
            ]),
      ],
    });
  };

  const openReportMenu = (storyId: string) => {
    setSheet({
      title: '¿Por qué lo reportas?',
      rows: REPORT_REASONS.map((reason) => ({
        label: REPORT_REASON_LABELS[reason],
        icon: 'flag' as const,
        onClick: () => void submitStoryReport(storyId, reason),
      })),
    });
  };

  const submitStoryReport = async (storyId: string, reason: ReportReason) => {
    setSheet(null);
    const result = await reportStory(storyId, reason);
    notify(result.status === 'ok' ? 'Reporte enviado a revisión.' : result.message);
  };

  const navigate = (route: WyRoute) => {
    switch (route) {
      case 'home':
        window.scrollTo({ top: 0, behavior: 'smooth' });
        break;
      case 'following':
        router.push('/siguiendo');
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
      case 'help':
        router.push('/ayuda');
        break;
      case 'profile':
        router.push('/cuenta');
        break;
      case 'my-stories':
        router.push('/mis-relatos');
        break;
      case 'explore':
        router.push('/explorar');
        break;
      default:
        notify('Esta sección llega con los próximos módulos.');
    }
  };

  const renderCard = (story: FollowingStory, index: number, authorName: string) => {
    const entry = toEntry(story, authorName, language);
    return (
      <div
        key={story.id}
        className="story-enter"
        style={{ animationDelay: `${Math.min(index, 8) * 45}ms` }}
      >
        <PostCard
          story={entry}
          isOwn={entry.isOwn}
          statusLabel={entry.status}
          recent={index === 0 && entry.isOwn}
          mediaUrl={entry.mediaUrl}
          audioUrl={entry.audioUrl}
          supported={supported.has(entry.id)}
          supportCount={supportCounts[entry.id]}
          saved={saved.has(entry.id)}
          followingAuthor={followedAuthors.has(entry.author)}
          followingStory={followStories.has(entry.id)}
          onSupport={() => void toggleSupport(entry.id)}
          onSave={() => void toggleSave(entry.id)}
          onFollowAuthor={() => void toggleFollowAuthor(entry.author)}
          onFollowStory={() => void toggleFollowStory(entry.id)}
          onOpenMenu={() => openPostMenu(entry.id)}
          onPlay={() => notify('Reproduciendo vista previa')}
          onAuthor={() => router.push(`/personaje/${encodeURIComponent(entry.author)}`)}
          onComment={() =>
            setCommentsFor({ id: story.id, title: story.title, author: entry.author, accompaniment: story.accompaniment })
          }
          onOpenStory={() => setReader({ id: story.id, title: story.title })}
          onShare={() =>
            setShareStory({
              id: entry.id,
              title: entry.title,
              text: entry.text,
              author: entry.author,
              initials: entry.initials,
              category: entry.category,
              externalShare: entry.externalShare,
              guestReadable: entry.guestReadable,
              format: entry.audioUrl
                ? 'Audio con transcripción'
                : entry.visualCardTheme
                  ? 'Tarjeta visual'
                  : 'Relato escrito',
            })
          }
        />
      </div>
    );
  };

  if (loading) {
    return (
      <PageSkeleton variant="feed" />
    );
  }

  const name = character?.name ?? '';
  const initials = initialsOf(character?.name);
  const visibleFeed =
    feedTab === 'following'
      ? (feedItems ?? []).filter((story) => followedAuthors.has(story.author.name))
      : (feedItems ?? []);

  return (
    <WyFrame
      characterInitials={initials}
      avatarUrl={character?.avatarUrl}
      activeRoute="home"
      onNavigate={navigate}
      onOpenAccount={openAccount}
      toast={toast}
      unreadNotifications={unreadCount}
      overlay={
        introOpen && introMode === 'choices' ? (
          <HowToStartModal
            onClose={closeIntro}
            onRead={() => {
              closeIntro();
              window.setTimeout(
                () => document.getElementById('feedList')?.scrollIntoView({ block: 'start', behavior: 'smooth' }),
                50,
              );
            }}
            onWrite={() => {
              closeIntro();
              router.push('/crear');
            }}
            onMood={() => {
              closeIntro();
              router.push('/mi-diario');
            }}
            onShowGuide={() => setIntroMode('guide')}
          />
        ) : introOpen ? (
          <StartGuideModal
            onClose={closeIntro}
            onShowChoices={() => setIntroMode('choices')}
            onLocate={(index) => {
              closeIntro();
              window.setTimeout(() => {
                const target =
                  index === 2
                    ? document.querySelector('#feedList .post-actions')
                    : document.querySelector('.composer-trigger');
                target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
              }, 80);
            }}
          />
        ) : metaStory ? (
          <StoryMetaModal
            story={metaStory}
            onClose={() => setMetaStory(null)}
            onSaved={() => {
              setMetaStory(null);
              notify('Cambios guardados.');
              void loadFeed({ silent: true });
            }}
          />
        ) : shareStory ? (
          <ShareStoryModal story={shareStory} onClose={() => setShareStory(null)} onNotify={notify} />
        ) : reader ? (
          <StoryViewer
            storyId={reader.id}
            title={reader.title}
            onNotify={notify}
            onClose={() => setReader(null)}
          />
        ) : moodOpen ? (
          <MoodModal
            name={moodName}
            value={moodValue}
            note={moodNote}
            daypart={moodDaypart}
            saving={moodSaving}
            error={moodError}
            onChangeName={setMoodName}
            onChangeValue={setMoodValue}
            onChangeNote={setMoodNote}
            onChangeDaypart={setMoodDaypart}
            onClose={() => setMoodOpen(false)}
            onSave={() => void saveMood()}
          />
        ) : null
      }
      sheet={sheet ? <Sheet title={sheet.title} rows={sheet.rows} onClose={() => setSheet(null)} /> : null}
      rightRail={
        <RightRail
          summaryHidden={summaryHidden}
          onToggleSummary={() => setSummaryHidden((value) => !value)}
          onMood={() => router.push('/mi-estado')}
          showRecommendation
        />
      }
    >
      {commentsFor ? (
        <CommentsPanel
          storyId={commentsFor.id}
          title={commentsFor.title}
          author={commentsFor.author}
          viewerName={character?.name}
          viewerAvatarUrl={character?.avatarUrl}
          accompaniment={commentsFor.accompaniment}
          onNotify={notify}
          onClose={() => setCommentsFor(null)}
        />
      ) : null}
      <section className="screen home-screen">
        <div className="welcome-row">
          <h1>{t('feed.greeting', { name: name || t('feed.guest') })}</h1>
          <button className="text-link" type="button" onClick={openIntro}>
            {t('feed.howToStart')}
          </button>
        </div>

        {moodRegisteredToday === false ? (
          <section className="quick-mood card compact-checkin">
            <div className="quick-title">
              <div>
                <h2>{t('feed.quickMood.title')}</h2>
                <p>
                  <Icon name="lock" /> {t('feed.quickMood.optional')}
                </p>
              </div>
              <button className="text-link" type="button" onClick={() => openMood()}>
                {t('feed.quickMood.register')}
              </button>
            </div>
            <div className="mood-choices mood-choices-v2 mood-choices-illustrated">
              {QUICK_MOODS.map((mood) => (
                <button
                  key={mood.name}
                  className="mood-choice"
                  type="button"
                  style={{ '--mood': mood.color } as CSSProperties}
                  onClick={() => openMood(mood.name)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="mood-illustration" src={mood.image} alt="" width={40} height={40} />
                  <small>{t(`mood.${mood.key}`)}</small>
                </button>
              ))}
              <button className="mood-choice mood-choice-more" type="button" onClick={() => openMood()}>
                <span className="mood-illustration mood-more-dots" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </span>
                <small>{t('feed.quickMood.more')}</small>
              </button>
            </div>
          </section>
        ) : moodRegisteredToday === true ? (
          <section className="quick-mood card compact-checkin checkin-done">
            <div className="quick-title">
              <div>
                <h2>{t('feed.quickMood.doneTitle')}</h2>
                <p>
                  <Icon name="lock" /> {t('feed.quickMood.doneCopy')}
                </p>
              </div>
              <button className="text-link" type="button" onClick={() => openMood()}>
                {t('feed.quickMood.registerAnother')}
              </button>
            </div>
          </section>
        ) : null}

        <section className="composer card">
          <div className="composer-top">
            <Avatar initials={initials} avatarUrl={character?.avatarUrl} />
            <button
              className="composer-trigger"
              type="button"
              onClick={() => router.push('/crear')}
            >
              <span>{t('feed.composer')}</span>
              <Icon name="edit" />
            </button>
          </div>
        </section>

        <div className="feed-tabs" role="tablist" aria-label={t('feed.tabs')}>
          <button
            type="button"
            role="tab"
            aria-selected={feedTab === 'for-you'}
            className={feedTab === 'for-you' ? 'active' : undefined}
            onClick={() => setFeedTab('for-you')}
          >
            {t('feed.forYou')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={feedTab === 'following'}
            className={feedTab === 'following' ? 'active' : undefined}
            onClick={() => setFeedTab('following')}
          >
            {t('feed.followingTab')}
          </button>
        </div>

        {feedError ? (
          <div className="auth-error" role="alert">
            {feedError}
            <button className="text-link" type="button" onClick={() => void loadFeed()} style={{ marginLeft: 8 }}>
              {t('common.retry')}
            </button>
          </div>
        ) : null}

        {feedLoading ? <SkeletonList kind="post" count={2} /> : null}

        <div id="feedList">
          {visibleFeed.length > 0
            ? visibleFeed.map((story, index) => renderCard(story, index, name))
            : null}

          {!feedLoading && !feedError && visibleFeed.length === 0 ? (
            <section className="empty-state">
              <h2>{t('feed.empty.title')}</h2>
              <p>{t('feed.empty.copy')}</p>
              <button className="secondary" type="button" onClick={() => router.push('/explorar')}>
                {t('feed.empty.cta')}
              </button>
            </section>
          ) : null}
        </div>
      </section>
    </WyFrame>
  );
}
