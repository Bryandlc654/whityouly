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
import JoinPrompt from '@/components/wy/JoinPrompt';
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
import { listSavedStories, saveStory, unsaveStory } from '@/lib/bookmarks';
import { saveAuthorPreference } from '@/lib/contentPreferences';
import {
  getFeed,
  listPublicStories,
  pauseStoryComments,
  reportStory,
  resumeStoryComments,
  viewPublicStory,
  type FollowingStory,
  type MyStory,
  type StoryVisibility,
} from '@/lib/stories';
import { REPORT_REASONS, type ReportReason } from '@/lib/moderation';
import { unreadNotificationsCount } from '@/lib/notifications';
import type { FeedStory } from '@/components/wy/feedData';
import { createEmotionalLog, daypartToLoggedAt, getEmotionalTodayStatus } from '@/lib/emotionalMap';
import { useI18n } from '@/components/providers/I18nProvider';
import { timeAgo } from '@/lib/i18n/format';
import { taxonomyLabel } from '@/lib/i18n/taxonomy';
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

/**
 * El API del feed ya puede incluir la visibilidad del relato, pero el tipo
 * compartido todavía no la declara: se lee de forma opcional.
 */
type FollowingStoryWithVisibility = FollowingStory & { visibility?: StoryVisibility };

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

type Translate = (key: string, vars?: Record<string, string | number>) => string;

const REPORT_REASON_KEYS: Record<ReportReason, string> = {
  SPAM: 'feed.report.reason.spam',
  HARASSMENT: 'feed.report.reason.harassment',
  OFFENSIVE: 'feed.report.reason.offensive',
  SEXUAL: 'feed.report.reason.sexual',
  THREATS: 'feed.report.reason.threats',
  IMPERSONATION: 'feed.report.reason.impersonation',
  ILLEGAL: 'feed.report.reason.illegal',
  OTHER: 'feed.report.reason.other',
};

function toEntry(
  story: FollowingStory,
  authorName: string,
  preferredLanguage: string,
  t: Translate,
): FeedEntry {
  const isOwn = story.author.name === authorName;
  return {
    id: story.id,
    author: story.author.name,
    initials: initialsOf(story.author.name),
    time: timeAgo(t, story.createdAt),
    category: story.categories[0] ?? t('post.story'),
    updateKind:
      story.opening?.updateKind ??
      (story.stageCount > 1 ? t('post.evolution', { count: story.stageCount }) : t('post.story')),
    updateDate: timeAgo(t, story.updatedAt),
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
  // Sin sesión el feed sigue siendo legible: se muestra la lista pública y las
  // acciones piden unirse en lugar de ejecutarse.
  const [guest, setGuest] = useState(false);
  const [joinReason, setJoinReason] = useState<string | null>(null);
  const [publicStory, setPublicStory] = useState<MyStory | null>(null);

  const [feedItems, setFeedItems] = useState<FollowingStory[] | null>(null);
  const [feedLoading, setFeedLoading] = useState(false);
  const [feedError, setFeedError] = useState('');

  const [followedAuthors, setFollowedAuthors] = useState<Set<string>>(new Set());
  const [supported, setSupported] = useState<Set<string>>(new Set());
  const [supportCounts, setSupportCounts] = useState<Record<string, number>>({});
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [followStories, setFollowStories] = useState<Set<string>>(new Set());

  const [reader, setReader] = useState<{ id: string; title: string } | null>(null);
  const [commentsFor, setCommentsFor] = useState<{
    id: string;
    title: string;
    author: string;
    accompaniment: string | null;
    commentsPaused: boolean;
  } | null>(null);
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

  /** Invitado: cualquier acción social abre la invitación en vez de ejecutarse. */
  const guardGuest = useCallback(
    (reason: string) => {
      if (!guest) return false;
      setJoinReason(reason);
      return true;
    },
    [guest],
  );

  useEffect(() => {
    const verifySession = async () => {
      const token = await ensureAccessToken();

      if (!token) {
        // Invitado: el feed público sigue disponible, sin redirigir al login.
        setGuest(true);
        setLoading(false);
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

    if (guest) {
      // Invitado: solo relatos públicos y ninguna llamada privada (seguidos,
      // apoyos, guardados, notificaciones ni estado emocional).
      const publicFeed = await listPublicStories({ limit: 60 });
      if (publicFeed.status !== 'ok') {
        setFeedError('feed.error');
        setFeedItems(null);
        setFeedLoading(false);
        return;
      }

      setFeedItems(publicFeed.data.items);
      setFeedLoading(false);
      return;
    }

    const [feed, follows, followedStories, supportedStories, savedStories, unread] = await Promise.all([
      getFeed(),
      listFollowing(),
      whatIFollow(),
      listSupportedStoryIds(),
      listSavedStories(),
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

    // Sembrar los guardados permite que el icono y el menú reflejen el estado
    // real después de recargar, no solo tras pulsar “Guardar”.
    if (savedStories.status === 'ok') {
      setSaved(new Set(savedStories.data.items.map((item) => item.id)));
    }

    if (unread.status === 'ok') {
      setUnreadCount(unread.data.count);
    }

    if (feed.status !== 'ok') {
      setFeedError('feed.error');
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
  }, [guest]);

  useEffect(() => {
    if (!loading) void loadFeed();
  }, [loading, loadFeed]);

  const loadMoodToday = useCallback(async () => {
    const result = await getEmotionalTodayStatus();
    if (result.status === 'ok') setMoodRegisteredToday(result.data.registered);
  }, []);

  useEffect(() => {
    if (!loading && !guest) void loadMoodToday();
  }, [guest, loading, loadMoodToday]);

  // La guía de publicación se abre sola únicamente para personajes recién
  // creados: quien ya usaba Whityouly no debe verla al cambiar de dominio o de
  // navegador (localStorage es por origen). Siempre se puede abrir a mano.
  useEffect(() => {
    if (guest || !character) return;
    const createdAt = character.createdAt ? Date.parse(character.createdAt) : NaN;
    if (Number.isNaN(createdAt) || Date.now() - createdAt > NEW_CHARACTER_WINDOW_MS) return;
    try {
      if (window.localStorage.getItem('withyouly-how-to-start-v58') === 'seen') return;
    } catch {
      return;
    }
    setIntroMode('guide');
    setIntroOpen(true);
  }, [character, guest]);

  // Si la pestaña sigue abierta al cambiar el día, se vuelve a comprobar.
  useEffect(() => {
    if (guest) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible') void loadMoodToday();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [guest, loadMoodToday]);

  const logout = useCallback(async () => {
    if (await endSession()) {
      router.push('/login');

    }
  }, [router]);

  const openAccount = () => {
    setSheet({
      title: t('nav.account'),
      rows: [
        { label: t('nav.myStories'), icon: 'book', onClick: () => router.push('/mis-relatos') },
        { label: t('accountMenu.editProfile'), icon: 'edit', onClick: () => router.push('/perfil/editar') },
        { label: t('accountMenu.myReports'), icon: 'flag', onClick: () => router.push('/mis-reportes') },
        { label: t('accountMenu.helpSupport'), icon: 'mail', onClick: () => router.push('/soporte') },
        { label: t('nav.settings'), icon: 'settings', onClick: () => router.push('/cuenta/configuracion') },
        { label: t('nav.logout'), icon: 'user', danger: true, onClick: () => void logout() },
      ],
    });
  };

  const openMood = (name = 'Esperanza') => {
    if (guardGuest(t('mood.modal.title'))) return;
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
    if (guardGuest(t('feed.howToStart'))) return;
    setIntroMode('choices');
    setIntroOpen(true);
  };

  const saveMood = async () => {
    if (guardGuest(t('mood.modal.title'))) return;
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
    notify(t('feed.toast.moodSaved', { emotion: moodName, value: moodValue }));
  };

  const toggleFollowAuthor = async (authorName: string) => {
    if (guardGuest(t('post.followAuthor'))) return;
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
    notify(isFollowing
      ? t('feed.toast.authorUnfollowed', { name: authorName })
      : t('feed.toast.authorFollowed', { name: authorName }));

    // El algoritmo pondera a los autores seguidos, así que se reordena el feed
    // sin bloquear la vista: los relatos de quien acabas de seguir suben solos.
    void loadFeed({ silent: true });
  };

  const toggleSupport = async (storyId: string) => {
    if (guardGuest(t('post.withYou'))) return;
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

    notify(active ? t('feed.toast.supportRemoved') : t('feed.toast.supportSent'));
  };

  const toggleFollowStory = async (storyId: string) => {
    if (guardGuest(t('post.followStory'))) return;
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
        ? t('feed.toast.storyUnfollowed')
        : t('feed.toast.storyFollowed'),
    );
  };

  const toggleSave = async (storyId: string) => {
    if (guardGuest(t('post.save'))) return;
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
    notify(active ? t('feed.toast.unsaved') : t('feed.toast.saved'));
  };

  const openStory = (story: FollowingStory) => {
    if (!guest) {
      setReader({ id: story.id, title: story.title });
      return;
    }

    // Invitado: se lee con el endpoint público; si el autor no lo permite, se
    // invita a unirse en vez de mostrar un error crudo.
    void (async () => {
      const result = await viewPublicStory(story.id);
      if (result.status === 'ok') {
        setPublicStory(result.data);
        return;
      }
      setJoinReason(t('story.join.community'));
    })();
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
      category: story.categories[0]
        ? taxonomyLabel(language, 'category', story.categories[0])
        : story.categories[0],
      externalShare: story.externalShare,
      guestReadable: story.guestReadable,
      format: story.opening?.audioUrl
        ? t('share.format.audio')
        : story.visualCardTheme
          ? t('share.format.visualCard')
          : t('share.format.written'),
    });
  };
  const openStoryEditor = (storyId: string) => {
    if (guardGuest(t('post.menu.edit'))) return;
    const story = (feedItems ?? []).find((item) => item.id === storyId);
    if (!story) return;

    setSheet(null);
    setMetaStory({
      id: story.id,
      title: story.title,
      // Se respeta la visibilidad real del relato; el fallback cubre respuestas
      // antiguas del API que aún no enviaban el campo.
      visibility: (story as FollowingStoryWithVisibility).visibility ?? 'PUBLIC',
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
    if (guardGuest(t('post.menu.title'))) return;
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
      result.data.commentsPaused ? t('feed.toast.commentsPaused') : t('feed.toast.commentsResumed'),
    );
  };

  const openPostMenu = (storyId: string) => {
    if (guardGuest(t('post.moreOptions'))) return;
    const story = (feedItems ?? []).find((item) => item.id === storyId);
    const authorName = story?.author.name;
    const isOwn = Boolean(story && authorName === name);

    setSheet({
      title: t('post.menu.title'),
      rows: [
        ...(isOwn
          ? [
              {
                label: t('post.menu.edit'),
                icon: 'edit' as const,
                onClick: () => openStoryEditor(storyId),
              },
              {
                label: story?.commentsPaused ? t('post.menu.resumeComments') : t('post.menu.pauseComments'),
                icon: 'message' as const,
                onClick: () => void toggleStoryComments(storyId),
              },
            ]
          : []),
        { label: t('post.menu.followUpdates'), icon: 'bell', onClick: () => void toggleFollowStory(storyId) },
        {
          label: saved.has(storyId) ? t('post.menu.unsave') : t('post.menu.save'),
          icon: 'bookmark',
          onClick: () => void toggleSave(storyId),
        },
        { label: t('post.menu.share'), icon: 'share', onClick: () => shareFromId(storyId) },
        ...(authorName && !isOwn
          ? [
              {
                label: t('post.menu.muteAuthor'),
                icon: 'eye' as const,
                onClick: () => {
                  void saveAuthorPreference(authorName, 'MUTE').then(() => {
                    notify(t('feed.toast.authorMuted'));
                    void loadFeed();
                  });
                },
              },
              {
                label: t('post.menu.lessAuthor'),
                icon: 'trend' as const,
                onClick: () => {
                  void saveAuthorPreference(authorName, 'LESS').then(() => {
                    notify(t('feed.toast.authorLess'));
                    void loadFeed();
                  });
                },
              },
              {
                label: t('post.menu.blockAuthor'),
                icon: 'lock' as const,
                danger: true,
                onClick: () => {
                  void saveAuthorPreference(authorName, 'BLOCK').then(() => {
                    notify(t('feed.toast.authorBlocked'));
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
                label: t('post.menu.report'),
                icon: 'flag' as const,
                danger: true,
                onClick: () => openReportMenu(storyId),
              },
            ]),
      ],
    });
  };

  const openReportMenu = (storyId: string) => {
    if (guardGuest(t('post.menu.report'))) return;
    setSheet({
      title: t('feed.report.title'),
      rows: REPORT_REASONS.map((reason) => ({
        label: t(REPORT_REASON_KEYS[reason]),
        icon: 'flag' as const,
        onClick: () => void submitStoryReport(storyId, reason),
      })),
    });
  };

  const submitStoryReport = async (storyId: string, reason: ReportReason) => {
    if (guardGuest(t('post.menu.report'))) return;
    setSheet(null);
    const result = await reportStory(storyId, reason);
    notify(result.status === 'ok' ? t('feed.toast.reportSent') : result.message);
  };

  const navigate = (route: WyRoute) => {
    if (guest) {
      // Invitado: puede explorar y consultar ayuda; las demás secciones piden
      // unirse sin sacarlo del feed.
      if (route === 'home') window.scrollTo({ top: 0, behavior: 'smooth' });
      else if (route === 'explore') router.push('/explorar');
      else if (route === 'help') router.push('/ayuda');
      else setJoinReason(t('join.generalTitle'));
      return;
    }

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
        notify(t('common.comingSoon'));
    }
  };

  const renderCard = (story: FollowingStory, index: number, authorName: string) => {
    const entry = toEntry(story, authorName, language, t);
    return (
      <div
        key={story.id}
        className="story-enter"
        style={{ animationDelay: `${Math.min(index, 8) * 45}ms` }}
      >
        <PostCard
          story={entry}
          featured={index === 0 && (guest || feedTab === 'for-you')}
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
          onPlay={() => notify(t('feed.toast.previewPlaying'))}
          onAuthor={() => router.push(`/personaje/${encodeURIComponent(entry.author)}`)}
          onComment={() => {
            if (guardGuest(t('post.comment'))) return;
            setCommentsFor({
              id: story.id,
              title: story.title,
              author: entry.author,
              accompaniment: story.accompaniment,
              commentsPaused: story.commentsPaused,
            });
          }}
          onOpenStory={() => openStory(story)}
          onShare={() =>
            setShareStory({
              id: entry.id,
              title: entry.title,
              text: entry.text,
              author: entry.author,
              initials: entry.initials,
              category: entry.category
                ? taxonomyLabel(language, 'category', entry.category)
                : entry.category,
              externalShare: entry.externalShare,
              guestReadable: entry.guestReadable,
              format: entry.audioUrl
                ? t('share.format.audio')
                : entry.visualCardTheme
                  ? t('share.format.visualCard')
                  : t('share.format.written'),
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
  const visibleFeed = guest
    ? (feedItems ?? [])
    : feedTab === 'following'
      ? (feedItems ?? []).filter((story) => followedAuthors.has(story.author.name))
      : (feedItems ?? []);

  return (
    <WyFrame
      characterInitials={initials}
      avatarUrl={guest ? undefined : character?.avatarUrl}
      activeRoute="home"
      className="feed-home"
      onNavigate={navigate}
      onOpenAccount={guest ? undefined : openAccount}
      toast={toast}
      unreadNotifications={guest ? 0 : unreadCount}
      publicView={guest}
      guestShell={guest}
      showAccess={guest}
      onJoin={() => setJoinReason(t('join.generalTitle'))}
      onCreate={() => {
        if (guest) {
          setJoinReason(t('join.generalTitle'));
          return;
        }
        router.push('/crear');
      }}
      overlay={
        joinReason ? (
          <JoinPrompt returnTo="/feed" reason={joinReason} onClose={() => setJoinReason(null)} />
        ) : introOpen && introMode === 'choices' ? (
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
              notify(t('feed.toast.changesSaved'));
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
        ) : publicStory ? (
          <StoryViewer
            story={publicStory}
            guest={{ returnTo: '/feed' }}
            onNotify={notify}
            onClose={() => setPublicStory(null)}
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
        guest ? (
          <section className="guest-invite">
            <h2>{t('feed.guestInvite.title')}</h2>
            <p>{t('feed.guestInvite.copy')}</p>
            <button
              className="primary"
              type="button"
              onClick={() => setJoinReason(t('join.generalTitle'))}
            >
              {t('join.createAccount')}
            </button>
            <button
              className="text-link"
              type="button"
              onClick={() => router.push('/cuenta/preferencias')}
            >
              {t('feed.guestInvite.language')}
            </button>
            <button
              className="text-link"
              type="button"
              onClick={() => router.push('/cuenta/preferencias')}
            >
              {t('prefs.appearance')}
            </button>
          </section>
        ) : (
          <RightRail
            summaryHidden={summaryHidden}
            onToggleSummary={() => setSummaryHidden((value) => !value)}
            onMood={() => router.push('/mi-estado')}
            showRecommendation
          />
        )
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
          // CommentsPanel todavía no declara esta prop; se envía igual para que
          // el panel pueda respetar los comentarios pausados en cuanto la exponga.
          {...{ commentsPaused: commentsFor.commentsPaused }}
          onNotify={notify}
          onClose={() => setCommentsFor(null)}
        />
      ) : null}
      <section className="screen home-screen">
        <div className="welcome-row">
          <h1>{guest ? t('feed.guestTitle') : t('feed.greeting', { name: name || t('feed.guest') })}</h1>
          <button className="text-link" type="button" onClick={openIntro}>
            {t('feed.howToStart')}
          </button>
        </div>

        {!guest && moodRegisteredToday === false ? (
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
        ) : moodRegisteredToday === true && !guest ? (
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
            {!guest ? <Avatar initials={initials} avatarUrl={character?.avatarUrl} /> : null}
            <button
              className="composer-trigger"
              type="button"
              onClick={() => {
                if (guest) {
                  setJoinReason(t('join.generalTitle'));
                  return;
                }
                router.push('/crear');
              }}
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
            aria-selected={guest ? true : feedTab === 'for-you'}
            className={guest || feedTab === 'for-you' ? 'active' : undefined}
            onClick={() => setFeedTab('for-you')}
          >
            {t('feed.forYou')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={guest ? false : feedTab === 'following'}
            className={!guest && feedTab === 'following' ? 'active' : undefined}
            onClick={() => {
              if (guest) {
                setJoinReason(t('join.generalTitle'));
                return;
              }
              setFeedTab('following');
            }}
          >
            {t('feed.followingTab')}
          </button>
        </div>

        {!guest ? (
          /* En móvil el buscador de la cabecera se oculta: este atajo mantiene la
             búsqueda a un toque desde el feed. Solo se muestra a ≤520 px. */
          <button
            type="button"
            className="secondary feed-search-shortcut"
            onClick={() => router.push('/explorar')}
            aria-label={t('search.aria')}
          >
            <Icon name="search" />
            <span>{t('common.search')}</span>
          </button>
        ) : null}

        {feedError ? (
          <div className="auth-error" role="alert">
            {t(feedError)}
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
              {!guest ? (
                <button className="secondary" type="button" onClick={() => router.push('/explorar')}>
                  {t('feed.empty.cta')}
                </button>
              ) : null}
            </section>
          ) : null}
        </div>
      </section>
    </WyFrame>
  );
}
