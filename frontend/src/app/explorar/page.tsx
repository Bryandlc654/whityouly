'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { API_URL } from '@/lib/api';
import { fetchAccount } from '@/lib/account';
import { ensureAccessToken, authFetch, logout as endSession, tokenStorage } from '@/lib/auth';
import type { CharacterSummary } from '@/components/feed/types';
import Avatar from '@/components/wy/Avatar';
import Icon from '@/components/wy/Icon';
import PostCard from '@/components/wy/PostCard';
import ShareStoryModal, { type ShareStoryData } from '@/components/wy/ShareStoryModal';
import StoryViewer from '@/components/wy/StoryViewer';
import RightRail from '@/components/wy/RightRail';
import GuestInvite from '@/components/wy/GuestInvite';
import JoinPrompt from '@/components/wy/JoinPrompt';
import WyFrame, { type WyRoute } from '@/components/wy/Shell';
import { Sheet, type SheetRow } from '@/components/wy/Overlays';
import { V58_EMOTIONS, V58_TOPICS } from '@/lib/v58Taxonomy';
import { listPublicStories, reportStory, type FollowingStory } from '@/lib/stories';
import { searchCharacters, type CharacterSearchItem } from '@/lib/characters';
import { getFeaturedStories, type FeaturedStory } from '@/lib/discovery';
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
import { REPORT_REASONS, type ReportReason } from '@/lib/moderation';
import type { FeedStory } from '@/components/wy/feedData';
import { useI18n } from '@/components/providers/I18nProvider';
import { timeAgo } from '@/lib/i18n/format';
import { taxonomyDescription, taxonomyLabel } from '@/lib/i18n/taxonomy';
import PageSkeleton, { SkeletonList } from '@/components/wy/PageSkeleton';

type SearchTab = 'all' | 'stories' | 'people' | 'categories';
type Scope = '' | 'peru' | 'global';
type Kind = '' | 'updates' | 'new' | 'closure';
type Sort = '' | 'recent';

interface FeedEntry extends FeedStory {
  isOwn: boolean;
  status?: 'DRAFT' | 'PUBLISHED';
  mediaUrl?: string | null;
  audioUrl?: string | null;
}

const TABS: { key: SearchTab; labelKey: string }[] = [
  { key: 'all', labelKey: 'explore.tab.all' },
  { key: 'stories', labelKey: 'common.stories' },
  { key: 'people', labelKey: 'search.people' },
  { key: 'categories', labelKey: 'explore.tab.categories' },
];

const KIND_LABEL_KEYS: Record<Exclude<Kind, ''>, string> = {
  updates: 'explore.kind.updates',
  new: 'explore.kind.new',
  closure: 'explore.kind.closure',
};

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


function initialsOf(name?: string | null) {
  if (!name) return '?';
  return name.trim().slice(0, 2).toUpperCase();
}

function normalizeSearch(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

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

export default function ExplorePage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t, language } = useI18n();

  const [character, setCharacter] = useState<CharacterSummary | null>(null);
  const [guest, setGuest] = useState(false);
  const [loading, setLoading] = useState(true);
  const [featured, setFeatured] = useState<FeaturedStory[]>([]);
  const [latest, setLatest] = useState<FollowingStory | null>(null);
  const [preferredLanguage, setPreferredLanguage] = useState('es');

  const [q, setQ] = useState('');
  const [selCat, setSelCat] = useState<string | null>(null);
  const [selEmo, setSelEmo] = useState<string | null>(null);
  const [selScope, setSelScope] = useState<Scope>('');
  const [selKind, setSelKind] = useState<Kind>('');
  const [selSort, setSelSort] = useState<Sort>('');
  const [tab, setTab] = useState<SearchTab>('all');

  const [stories, setStories] = useState<FollowingStory[]>([]);
  const [people, setPeople] = useState<CharacterSearchItem[]>([]);
  const [following, setFollowing] = useState<Set<string>>(new Set());
  const [followStories, setFollowStories] = useState<Set<string>>(new Set());
  const [supported, setSupported] = useState<Set<string>>(new Set());
  const [supportCounts, setSupportCounts] = useState<Record<string, number>>({});
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [busyAuthor, setBusyAuthor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draftCat, setDraftCat] = useState('');
  const [draftEmo, setDraftEmo] = useState('');
  const [draftScope, setDraftScope] = useState<Scope>('');
  const [draftKind, setDraftKind] = useState<Kind>('');
  const [draftSort, setDraftSort] = useState<Sort>('');

  const [sheet, setSheet] = useState<{ title: string; rows: SheetRow[] } | null>(null);
  const [toast, setToast] = useState('');
  const [summaryHidden, setSummaryHidden] = useState(false);
  const [reader, setReader] = useState<{ id: string; title: string } | null>(null);
  const [shareStory, setShareStory] = useState<ShareStoryData | null>(null);
  const [joinReason, setJoinReason] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const term = q.trim();
  const searchMode = Boolean(term || selCat || selEmo || selScope || selKind || selSort);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2400);
  }, []);

  const requireAuth = useCallback(() => {
    if (!guest) return false;
    setJoinReason(t('join.generalTitle'));
    return true;
  }, [guest, t]);

  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  // Contenido público: se carga siempre, con o sin sesión.
  useEffect(() => {
    let active = true;

    void getFeaturedStories(6).then((result) => {
      if (active && result.status === 'ok') setFeatured(result.data.items);
    });

    // Si no hay destacados, se recomienda el relato público más reciente.
    void listPublicStories({ limit: 1 }).then((result) => {
      if (active && result.status === 'ok') setLatest(result.data.items[0] ?? null);
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    const verify = async () => {
      const token = await ensureAccessToken();
      if (!active) return;

      if (!token) {
        setGuest(true);
        setLoading(false);
        return;
      }

      let authenticated = false;

      try {
        const res = await authFetch(`${API_URL}/characters/me`);
        if (!active) return;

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
          authenticated = true;
        }
      } catch (err) {
        console.error('Error verificando sesión', err);
      } finally {
        if (active) setLoading(false);
      }

      if (!active || !authenticated) return;

      // Datos personales: solo con sesión confirmada.
      void fetchAccount().then((result) => {
        if (active && result.status === 'ok') {
          setPreferredLanguage(result.data.preferences.language || 'es');
        }
      });

      void listFollowing().then((result) => {
        if (active && result.status === 'ok') {
          setFollowing(new Set(result.data.items.map((item) => item.name)));
        }
      });

      void listSupportedStoryIds().then((result) => {
        if (active && result.status === 'ok') {
          setSupported(new Set(result.data.storyIds));
        }
      });

      void whatIFollow().then((result) => {
        if (active && result.status === 'ok') {
          setFollowStories(new Set(result.data.stories.map((story) => story.id)));
        }
      });

      // Sembrar los guardados mantiene el icono y el menú correctos al recargar.
      void listSavedStories().then((result) => {
        if (active && result.status === 'ok') {
          setSaved(new Set(result.data.items.map((item) => item.id)));
        }
      });
    };

    void verify();

    return () => {
      active = false;
    };
  }, [router]);

  // La URL es la fuente de verdad de la búsqueda: así el buscador de la
  // cabecera funciona también cuando ya estamos en /explorar (misma ruta,
  // query distinta). Se aplica solo cuando cambian los parámetros para no
  // pisar los filtros que la persona elige a mano.
  const appliedParams = useRef('');
  useEffect(() => {
    const key = searchParams.toString();
    if (key === appliedParams.current) return;
    appliedParams.current = key;

    const initialQ = searchParams.get('q');
    const initialTab = searchParams.get('tab');
    const category = searchParams.get('category') ?? searchParams.get('topic');
    const emotion = searchParams.get('emotion');
    const scope = searchParams.get('scope');
    const kind = searchParams.get('kind');
    const sort = searchParams.get('sort');

    setQ(initialQ ?? '');
    setSelCat(category);
    setSelEmo(emotion);
    setSelScope(scope === 'peru' || scope === 'global' ? scope : '');
    setSelKind(kind === 'updates' || kind === 'new' || kind === 'closure' ? kind : '');
    setSelSort(sort === 'recent' ? 'recent' : '');
    if (initialTab === 'personajes') setTab('people');
    else if (initialTab === 'historias') setTab('stories');
  }, [searchParams]);

  useEffect(() => {
    if (!searchMode) {
      setStories([]);
      setPeople([]);
      setBusy(false);
      setError('');
      return;
    }

    let active = true;
    setBusy(true);
    setError('');

    const timer = setTimeout(async () => {
      const [storyResult, peopleResult] = await Promise.all([
        listPublicStories({
          q: term || undefined,
          category: selCat ?? undefined,
          emotion: selEmo ?? undefined,
          countryCode: selScope === 'peru' ? 'PE' : undefined,
          limit: 50,
        }),
        term
          ? searchCharacters(term, 12)
          : Promise.resolve({
              status: 'ok' as const,
              data: { items: [] as CharacterSearchItem[] },
            }),
      ]);

      if (!active) return;
      setBusy(false);

      if (storyResult.status === 'ok') {
        let items = storyResult.data.items;

        if (selKind === 'updates') items = items.filter((story) => story.stageCount > 1);
        else if (selKind === 'new') items = items.filter((story) => story.stageCount <= 1);
        else if (selKind === 'closure') {
          items = items.filter((story) =>
            /cierr|cerrar/i.test(story.opening?.updateKind ?? ''),
          );
        }

        if (selSort === 'recent') {
          items = [...items].sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
          );
        }

        setStories(items);
      } else {
        setStories([]);
        setError(storyResult.message);
      }

      setPeople(peopleResult.status === 'ok' ? peopleResult.data.items : []);
    }, 220);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [searchMode, term, selCat, selEmo, selScope, selKind, selSort, refreshKey]);

  useEffect(() => {
    if (!searchMode) return;
    setTab(term ? 'all' : 'stories');
  }, [searchMode, term, selCat, selEmo, selScope, selKind, selSort]);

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
        { label: t('accountMenu.whatIFollow'), icon: 'users', onClick: () => router.push('/siguiendo') },
        { label: t('accountMenu.editProfile'), icon: 'edit', onClick: () => router.push('/perfil/editar') },
        { label: t('accountMenu.myReports'), icon: 'flag', onClick: () => router.push('/mis-reportes') },
        { label: t('accountMenu.helpSupport'), icon: 'mail', onClick: () => router.push('/soporte') },
        { label: t('nav.settings'), icon: 'settings', onClick: () => router.push('/cuenta/configuracion') },
        { label: t('nav.logout'), icon: 'user', danger: true, onClick: () => void logout() },
      ],
    });
  };

  const navigate = (route: WyRoute) => {
    if (guest) {
      if (route === 'home') router.push('/feed');
      else if (route === 'explore') window.scrollTo({ top: 0, behavior: 'smooth' });
      else if (route === 'help') router.push('/ayuda');
      else if (route === 'my-stories') router.push('/mis-relatos');
      else if (route === 'following') router.push('/siguiendo');
      else if (route === 'mood') router.push('/mi-diario');
      else if (route === 'profile') router.push('/cuenta');
      else if (route === 'notifications') router.push('/notificaciones');
      else if (route === 'tree') router.push('/mi-arbol');
      else if (route === 'pulso') router.push('/pulso');
      else setJoinReason(t('join.generalTitle'));
      return;
    }

    switch (route) {
      case 'home':
        router.push('/feed');
        break;
      case 'following':
        router.push('/siguiendo');
        break;
      case 'profile':
        router.push('/cuenta');
        break;
      case 'my-stories':
        router.push('/mis-relatos');
        break;
      case 'explore':
        window.scrollTo({ top: 0, behavior: 'smooth' });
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
      default:
        notify(t('common.comingSoon'));
    }
  };

  const openFilters = () => {
    setDraftCat(selCat ?? '');
    setDraftEmo(selEmo ?? '');
    setDraftScope(selScope);
    setDraftKind(selKind);
    setDraftSort(selSort);
    setFiltersOpen(true);
  };

  const applyFilters = () => {
    setSelCat(draftCat || null);
    setSelEmo(draftEmo || null);
    setSelScope(draftScope);
    setSelKind(draftKind);
    setSelSort(draftSort);
    setFiltersOpen(false);
  };

  const clearFilters = () => {
    setSelCat(null);
    setSelEmo(null);
    setSelScope('');
    setSelKind('');
    setSelSort('');
    setDraftCat('');
    setDraftEmo('');
    setDraftScope('');
    setDraftKind('');
    setDraftSort('');
    setFiltersOpen(false);
  };

  const toggleFollow = async (name: string) => {
    if (requireAuth()) return;
    const isFollowing = following.has(name);
    setBusyAuthor(name);
    const result = isFollowing ? await unfollowCharacter(name) : await followCharacter(name);
    setBusyAuthor(null);

    if (result.status !== 'ok') {
      notify(result.message);
      return;
    }

    setFollowing((prev) => {
      const next = new Set(prev);
      if (isFollowing) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const toggleSupport = async (storyId: string) => {
    if (requireAuth()) return;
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
      const followed = await whatIFollow();
      if (followed.status === 'ok') {
        setFollowStories(new Set(followed.data.stories.map((story) => story.id)));
      }
    } else {
      setFollowStories((prev) => new Set(prev).add(storyId));
    }

    notify(active ? t('feed.toast.supportRemoved') : t('feed.toast.supportSent'));
  };

  const toggleFollowStory = async (storyId: string) => {
    if (requireAuth()) return;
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
    if (requireAuth()) return;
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

  const shareFromId = (storyId: string) => {
    const story = stories.find((item) => item.id === storyId);
    if (!story) return;
    const entry = toEntry(story, character?.name ?? '', preferredLanguage, t);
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
    });
  };

  const openPostMenu = (storyId: string) => {
    if (requireAuth()) return;
    const story = stories.find((item) => item.id === storyId);
    const authorName = story?.author.name;
    setSheet({
      title: t('post.menu.title'),
      rows: [
        { label: t('post.menu.followUpdates'), icon: 'bell', onClick: () => void toggleFollowStory(storyId) },
        {
          label: saved.has(storyId) ? t('post.menu.unsave') : t('post.menu.save'),
          icon: 'bookmark',
          onClick: () => void toggleSave(storyId),
        },
        { label: t('post.menu.share'), icon: 'share', onClick: () => shareFromId(storyId) },
        ...(authorName && authorName !== character?.name
          ? [
              {
                label: t('post.menu.muteAuthor'),
                icon: 'eye' as const,
                onClick: () => {
                  void saveAuthorPreference(authorName, 'MUTE').then(() => {
                    notify(t('feed.toast.authorMuted'));
                    setRefreshKey((value) => value + 1);
                  });
                },
              },
              {
                label: t('post.menu.lessAuthor'),
                icon: 'trend' as const,
                onClick: () => {
                  void saveAuthorPreference(authorName, 'LESS').then(() => {
                    notify(t('feed.toast.authorLess'));
                    setRefreshKey((value) => value + 1);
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
                    setRefreshKey((value) => value + 1);
                  });
                },
              },
            ]
          : []),
        {
          label: t('post.menu.report'),
          icon: 'flag',
          danger: true,
          onClick: () => openReportMenu(storyId),
        },
      ],
    });
  };

  const openReportMenu = (storyId: string) => {
    if (requireAuth()) return;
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
    if (requireAuth()) return;
    setSheet(null);
    const result = await reportStory(storyId, reason);
    notify(result.status === 'ok' ? t('feed.toast.reportSent') : result.message);
  };

  // v58 muestra siempre sus 7 temas y 8 emociones públicas, en este orden.
  const categories = V58_TOPICS.map((topic) => ({ id: topic.name, name: topic.name }));
  const emotions = V58_EMOTIONS.map((name) => ({ id: name, name }));
  // v58 recomienda un solo relato bajo «Relatos que podrían acompañarte».
  const recommended: FollowingStory | null = featured[0] ?? latest;
  const categoryMatches = term
    ? [
        ...categories
          .filter((item) => normalizeSearch(item.name).includes(normalizeSearch(term)))
          .map((item) => ({ name: item.name, kind: 'category' as const })),
        ...emotions
          .filter((item) => normalizeSearch(item.name).includes(normalizeSearch(term)))
          .map((item) => ({ name: item.name, kind: 'emotion' as const })),
      ]
    : [];

  const activeFilters: { key: string; label: string }[] = [];
  if (selCat) activeFilters.push({ key: 'category', label: taxonomyLabel(language, 'category', selCat) });
  if (selEmo) activeFilters.push({ key: 'emotion', label: taxonomyLabel(language, 'emotion', selEmo) });
  if (selKind) activeFilters.push({ key: 'kind', label: t(KIND_LABEL_KEYS[selKind]) });
  if (selSort) activeFilters.push({ key: 'sort', label: t('explore.filters.recent') });
  if (selScope) activeFilters.push({
    key: 'scope',
    label: selScope === 'peru' ? t('explore.scope.peru') : t('explore.scope.global'),
  });

  const removeFilter = (key: string) => {
    if (key === 'category') setSelCat(null);
    else if (key === 'emotion') setSelEmo(null);
    else if (key === 'kind') setSelKind('');
    else if (key === 'sort') setSelSort('');
    else if (key === 'scope') setSelScope('');
  };

  const renderStory = (story: FollowingStory) => {
    const entry = toEntry(story, character?.name ?? '', preferredLanguage, t);
    return (
      <PostCard
        key={story.id}
        story={entry}
        isOwn={entry.isOwn}
        statusLabel={entry.status}
        mediaUrl={entry.mediaUrl}
        audioUrl={entry.audioUrl}
        supported={supported.has(entry.id)}
        supportCount={supportCounts[entry.id]}
        saved={saved.has(entry.id)}
        followingAuthor={following.has(entry.author)}
        followingStory={followStories.has(entry.id)}
        onSupport={() => void toggleSupport(entry.id)}
        onSave={() => void toggleSave(entry.id)}
        onFollowAuthor={() => void toggleFollow(entry.author)}
        onFollowStory={() => void toggleFollowStory(entry.id)}
        onOpenMenu={() => openPostMenu(entry.id)}
        onPlay={() => notify(t('feed.toast.previewPlaying'))}
        onAuthor={() => router.push(`/personaje/${encodeURIComponent(entry.author)}`)}
        onComment={() => setReader({ id: story.id, title: story.title })}
        onOpenStory={() => setReader({ id: story.id, title: story.title })}
        onShare={() => shareFromId(entry.id)}
      />
    );
  };

  const renderPerson = (person: CharacterSearchItem) => {
    const isSelf = person.name === character?.name;
    const isFollowing = following.has(person.name);
    const openProfile = () =>
      router.push(isSelf ? '/cuenta' : `/personaje/${encodeURIComponent(person.name)}`);
    return (
      <article key={person.name} className="card follow-row explore-person">
        <button
          className="explore-person-avatar"
          type="button"
          onClick={openProfile}
          aria-label={t('explore.viewProfileAria', { name: person.name })}
        >
          <Avatar initials={initialsOf(person.name)} avatarUrl={person.avatarUrl} size="sm" />
        </button>
        <div>
          <button className="explore-person-name" type="button" onClick={openProfile}>
            <b>{person.name}</b>
          </button>
          <small>@{person.name.toLowerCase()}</small>
          {person.tagline ? <small>{person.tagline}</small> : null}
        </div>
        {isSelf ? (
          <button className="text-link" type="button" onClick={() => router.push('/cuenta')}>
            {t('explore.viewProfile')}
          </button>
        ) : (
          <button
            className={`secondary${isFollowing ? ' following' : ''}`}
            type="button"
            disabled={busyAuthor === person.name}
            onClick={() => void toggleFollow(person.name)}
          >
            {isFollowing ? t('common.following') : t('explore.followAuthor')}
          </button>
        )}
      </article>
    );
  };

  const renderCategoryMatches = () =>
    categoryMatches.map((item) => {
      const active = item.kind === 'category' ? selCat === item.name : selEmo === item.name;
      return (
        <button
          key={`${item.kind}-${item.name}`}
          className={`filter-pill${active ? ' active' : ''}`}
          type="button"
          onClick={() => {
            if (item.kind === 'category') setSelCat(active ? null : item.name);
            else setSelEmo(active ? null : item.name);
          }}
        >
          {taxonomyLabel(language, item.kind === 'category' ? 'category' : 'emotion', item.name)}
        </button>
      );
    });

  const emptyResults = (
    <div className="empty-state">
      <h2>{t('explore.empty.title')}</h2>
      <p>{t('explore.empty.copy')}</p>
      {activeFilters.length > 0 ? (
        <button className="secondary" type="button" onClick={clearFilters}>
          {t('explore.clearFilters')}
        </button>
      ) : null}
    </div>
  );

  const storyResults = stories.length > 0 ? <>{stories.map(renderStory)}</> : null;
  const personResults = people.length > 0 ? people.map(renderPerson) : null;
  const categoryResults = categoryMatches.length > 0 ? (
    <div className="filter-row">{renderCategoryMatches()}</div>
  ) : null;

  let results: ReactNode = null;
  if (tab === 'people') {
    results = personResults ?? emptyResults;
  } else if (tab === 'stories') {
    results = storyResults ?? emptyResults;
  } else if (tab === 'categories') {
    results = categoryResults ?? emptyResults;
  } else {
    results = (
      <>
        {personResults ? (
          <>
            <h2 className="search-section-title">{t('search.people')}</h2>
            {personResults}
          </>
        ) : null}
        {categoryResults ? (
          <>
            <h2 className="search-section-title">{t('explore.tab.categories')}</h2>
            {categoryResults}
          </>
        ) : null}
        {storyResults ? (
          <>
            <h2 className="search-section-title">{t('common.stories')}</h2>
            {storyResults}
          </>
        ) : null}
        {!personResults && !categoryResults && !storyResults ? emptyResults : null}
      </>
    );
  }

  if (loading) {
    return (
      <PageSkeleton variant="grid" />
    );
  }

  return (
    <WyFrame
      characterInitials={initialsOf(character?.name)}
      avatarUrl={character?.avatarUrl}
      activeRoute="explore"
      className="feed-home explore-home"
      guestShell={guest}
      onNavigate={navigate}
      onOpenAccount={guest ? undefined : openAccount}
      toast={toast}
      publicView={guest}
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
          <JoinPrompt returnTo="/explorar" reason={joinReason} onClose={() => setJoinReason(null)} />
        ) : (
        <>
          {filtersOpen ? (
            <div className="modal discovery-filter-modal" role="dialog" aria-modal="true" aria-label={t('explore.filters.title')}>
              <div className="modal-head">
                <div>
                  <h2>{t('explore.filters.title')}</h2>
                  <p>{t('explore.filters.subtitle')}</p>
                </div>
                <button className="close" type="button" onClick={() => setFiltersOpen(false)} aria-label={t('explore.filters.closeAria')}>
                  <Icon name="x" />
                </button>
              </div>

              <div className="discovery-filter-fields">
                <div>
                  <label htmlFor="filterTopic">{t('explore.filters.topic')}</label>
                  <select id="filterTopic" value={draftCat} onChange={(event) => setDraftCat(event.target.value)}>
                    <option value="">{t('explore.filters.allTopics')}</option>
                    {categories.map((item) => (
                      <option key={item.id} value={item.name}>
                        {taxonomyLabel(language, 'category', item.name)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="filterEmotion">{t('explore.filters.emotion')}</label>
                  <select id="filterEmotion" value={draftEmo} onChange={(event) => setDraftEmo(event.target.value)}>
                    <option value="">{t('explore.filters.allEmotions')}</option>
                    {emotions.map((item) => (
                      <option key={item.id} value={item.name}>
                        {taxonomyLabel(language, 'emotion', item.name)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="filterKind">{t('explore.filters.kind')}</label>
                  <select
                    id="filterKind"
                    value={draftKind}
                    onChange={(event) => setDraftKind(event.target.value as Kind)}
                  >
                    <option value="">{t('explore.filters.allStories')}</option>
                    <option value="updates">{t('explore.kind.updates')}</option>
                    <option value="new">{t('explore.kind.new')}</option>
                    <option value="closure">{t('explore.kind.closure')}</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="filterOrder">{t('explore.filters.order')}</label>
                  <select
                    id="filterOrder"
                    value={draftSort}
                    onChange={(event) => setDraftSort(event.target.value as Sort)}
                  >
                    <option value="">{t('explore.filters.recommended')}</option>
                    <option value="recent">{t('explore.filters.recent')}</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="filterScope">{t('explore.filters.scope')}</label>
                  <select
                    id="filterScope"
                    value={draftScope}
                    onChange={(event) => setDraftScope(event.target.value as Scope)}
                  >
                    <option value="">{t('explore.filters.all')}</option>
                    <option value="peru">{t('explore.scope.peru')}</option>
                    <option value="global">{t('explore.scope.global')}</option>
                  </select>
                </div>
              </div>

              <div className="modal-actions">
                <button className="ghost" type="button" onClick={clearFilters}>
                  {t('explore.filters.removeAll')}
                </button>
                <button className="primary" type="button" onClick={applyFilters}>
                  {t('explore.filters.apply')}
                </button>
              </div>
            </div>
          ) : null}

          {reader ? (
            <StoryViewer
              storyId={reader.id}
              title={reader.title}
              onClose={() => setReader(null)}
              onNotify={notify}
            />
          ) : null}

          {shareStory ? (
            <ShareStoryModal story={shareStory} onClose={() => setShareStory(null)} onNotify={notify} />
          ) : null}
        </>
        )
      }
      sheet={sheet ? <Sheet title={sheet.title} rows={sheet.rows} onClose={() => setSheet(null)} /> : null}
      rightRail={
        guest ? (
          <GuestInvite onJoin={() => setJoinReason(t('join.generalTitle'))} />
        ) : (
          <RightRail
            summaryHidden={summaryHidden}
            onToggleSummary={() => setSummaryHidden((value) => !value)}
            onMood={() => router.push('/mi-estado')}
          />
        )
      }
    >
      <section className="screen explore-page">
        <div className="screen-heading">
          <div>
            <h1>{searchMode ? t('explore.heading.search') : t('nav.explore')}</h1>
            <p>
              {searchMode
                ? t('explore.subtitle.search')
                : t('explore.subtitle.explore')}
            </p>
          </div>
          <button className="secondary" type="button" onClick={openFilters}>
            <Icon name="settings" /> {t('explore.filters.open')}
          </button>
        </div>

        <label className="search-input">
          <Icon name="search" />
          <input
            type="search"
            value={q}
            placeholder={t('explore.searchPlaceholder')}
            aria-label={t('explore.searchPlaceholder')}
            onChange={(event) => setQ(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') setQ(event.currentTarget.value.trim());
            }}
          />
          <button className="ghost" type="button" onClick={() => setQ(q.trim())}>
            {t('common.search')}
          </button>
        </label>

        {activeFilters.length > 0 ? (
          <div className="active-discovery-filters" aria-label={t('explore.filters.applied')}>
            {activeFilters.map((filter) => (
              <button
                key={filter.key}
                className="filter-pill active"
                type="button"
                aria-label={t('explore.removeFilterAria', { label: filter.label })}
                onClick={() => removeFilter(filter.key)}
              >
                {filter.label}
                <Icon name="x" />
              </button>
            ))}
            <button className="text-link" type="button" onClick={clearFilters}>
              {t('explore.clearFilters')}
            </button>
          </div>
        ) : null}

        {!searchMode ? (
          <>
            <div className="filter-row" role="group" aria-label={t('explore.discoveryAria')}>
              <button
                className="filter-pill"
                type="button"
                onClick={clearFilters}
              >
                {t('explore.filters.recommended')}
              </button>
              <button
                className={`filter-pill${selScope === 'peru' ? ' active' : ''}`}
                type="button"
                onClick={() => setSelScope('peru')}
              >
                {t('explore.scope.peru')}
              </button>
              <button
                className={`filter-pill${selScope === 'global' ? ' active' : ''}`}
                type="button"
                onClick={() => setSelScope('global')}
              >
                {t('explore.scope.global')}
              </button>
              <button
                className={`filter-pill${selEmo === 'Esperanza' ? ' active' : ''}`}
                type="button"
                onClick={() => setSelEmo('Esperanza')}
              >
                {taxonomyLabel(language, 'emotion', 'Esperanza')}
              </button>
              <button
                className={`filter-pill${selCat === 'Relación conmigo' ? ' active' : ''}`}
                type="button"
                onClick={() => setSelCat('Relación conmigo')}
              >
                {taxonomyLabel(language, 'category', 'Relación conmigo')}
              </button>
            </div>

            <h2 className="discovery-section-title">{t('explore.byTopic')}</h2>
            <div className="category-grid">
              {V58_TOPICS.map((topic) => (
                <button
                  key={topic.name}
                  className="category-tile"
                  type="button"
                  onClick={() => setSelCat(topic.name)}
                >
                  <span>
                    <Icon name={topic.icon} />
                  </span>
                  <b>{taxonomyLabel(language, 'category', topic.name)}</b>
                  <small>{taxonomyDescription(language, topic.name, topic.description)}</small>
                </button>
              ))}
            </div>

            <section className="emotion-discovery">
              <h2 className="discovery-section-title">{t('explore.byEmotion')}</h2>
              <div className="filter-row">
                {emotions.map((item) => (
                  <button
                    key={item.id}
                    className={`filter-pill${selEmo === item.name ? ' active' : ''}`}
                    type="button"
                    onClick={() => setSelEmo(item.name)}
                  >
                    {taxonomyLabel(language, 'emotion', item.name)}
                  </button>
                ))}
              </div>
            </section>

            {recommended ? (
              <>
                <div className="section-title">
                  <div>
                    <h2>{t('explore.recommendedTitle')}</h2>
                  </div>
                </div>
                {renderStory(recommended)}
              </>
            ) : null}
          </>
        ) : (
          <>
            <div className="filter-row search-result-tabs" role="tablist" aria-label={t('explore.tabsAria')}>
              {TABS.map((item) => (
                <button
                  key={item.key}
                  className={`filter-pill${tab === item.key ? ' active' : ''}`}
                  type="button"
                  role="tab"
                  aria-selected={tab === item.key}
                  onClick={() => setTab(item.key)}
                >
                  {t(item.labelKey)}
                </button>
              ))}
            </div>

            <p className="search-result-query">
              {term
                ? t('explore.query.resultsFor', { term })
                : activeFilters.length
                  ? t('explore.query.filtered')
                  : t('explore.query.recommended')}
              {tab === 'stories'
                ? t(stories.length === 1 ? 'explore.count.one' : 'explore.count.many', {
                    count: stories.length,
                  })
                : ''}
            </p>

            {busy ? <SkeletonList kind="post" count={2} /> : null}
            {error ? (
              <div className="auth-error" role="alert">
                {error}
              </div>
            ) : null}

            <div className="search-results">{!busy && !error ? results : null}</div>
          </>
        )}
      </section>
    </WyFrame>
  );
}
