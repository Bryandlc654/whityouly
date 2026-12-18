'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { API_URL } from '@/lib/api';
import { ensureAccessToken, authFetch, logout as endSession, tokenStorage } from '@/lib/auth';
import type { CharacterSummary } from '@/components/feed/types';
import WyFrame, { type WyRoute } from '@/components/wy/Shell';
import RightRail from '@/components/wy/RightRail';
import GuestInvite from '@/components/wy/GuestInvite';
import JoinPrompt from '@/components/wy/JoinPrompt';
import Icon from '@/components/wy/Icon';
import { Sheet, type SheetRow } from '@/components/wy/Overlays';
import StoryComposer from '@/components/wy/StoryComposer';
import ShareStoryModal, { type ShareStoryData } from '@/components/wy/ShareStoryModal';
import type { StoryDraftSeed } from '@/components/wy/StoryForm';
import StoryMetaModal, { type EditableStory } from '@/components/wy/StoryMetaModal';
import StoryDetailModal from '@/components/wy/StoryDetailModal';
import StoryViewer from '@/components/wy/StoryViewer';
import { listSavedStories, unsaveStory, type SavedStory } from '@/lib/bookmarks';
import {
  deleteStory,
  featureStory,
  getMyStory,
  listMyStories,
  publishStory,
  unfeatureStory,
  unpublishStory,
  withdrawStory,
  type MyStory,
  type MyStoryListItem,
  type StoryStatus,
} from '@/lib/stories';
import {
  APPEAL_MESSAGE_MAX_LENGTH,
  APPEAL_MESSAGE_MIN_LENGTH,
  createAppeal,
  listMyAppeals,
  type Appeal,
} from '@/lib/moderation';
import { SkeletonList } from '@/components/wy/PageSkeleton';
import { useI18n } from '@/components/providers/I18nProvider';
import { localeFor, timeAgo } from '@/lib/i18n/format';

type StatusFilter = 'DRAFT' | 'PUBLISHED';
type StoryView = 'published' | 'drafts' | 'saved';

// Estados en los que un relato propio está oculto (moderado) y, por tanto, se
// puede apelar. Coincide con las condiciones del backend.
const APPEALABLE_STATUSES: StoryStatus[] = ['HIDDEN', 'MODERATED', 'REPORTED'];

function isAppealable(status: StoryStatus): boolean {
  return APPEALABLE_STATUSES.includes(status);
}

function statusKey(status: StoryStatus): string {
  if (status === 'PUBLISHED') return 'myStories.status.published';
  if (status === 'WITHDRAWN') return 'myStories.status.withdrawn';
  if (status === 'HIDDEN' || status === 'MODERATED' || status === 'REPORTED') return 'myStories.status.hidden';
  return 'common.draft';
}

const APPEAL_STATUS_KEYS: Record<Appeal['status'], string> = {
  PENDING: 'myStories.appeal.pending',
  ACCEPTED: 'myStories.appeal.accepted',
  REJECTED: 'myStories.appeal.rejected',
};

const VIEWS: { id: StoryView; labelKey: string }[] = [
  { id: 'published', labelKey: 'myStories.tab.published' },
  { id: 'drafts', labelKey: 'myStories.tab.drafts' },
  { id: 'saved', labelKey: 'myStories.tab.saved' },
];

function initialsOf(name?: string | null) {
  if (!name) return '?';
  return name.trim().slice(0, 2).toUpperCase();
}

function formatDate(value: string, locale: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

/** Fecha corta de los borradores de v58 (toLocaleDateString es-PE). */
function draftDate(value: string, locale: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(locale, { timeZone: 'America/Lima' });
}

const VIEW_HEADINGS: Record<Exclude<StoryView, 'published'>, { titleKey: string; hintKey: string }> = {
  drafts: { titleKey: 'myStories.tab.drafts', hintKey: 'myStories.drafts.hint' },
  saved: { titleKey: 'myStories.saved.title', hintKey: 'myStories.saved.hint' },
};


export default function MyStoriesPage() {
  const router = useRouter();
  const { t, language } = useI18n();

  const [character, setCharacter] = useState<CharacterSummary | null>(null);
  const [guest, setGuest] = useState(false);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');

  const [stories, setStories] = useState<MyStoryListItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [listLoading, setListLoading] = useState(false);
  const [view, setView] = useState<StoryView>('published');
  const [saved, setSaved] = useState<SavedStory[]>([]);
  const [savedLoading, setSavedLoading] = useState(false);
  const [savedError, setSavedError] = useState('');
  const filter: StatusFilter = view === 'drafts' ? 'DRAFT' : 'PUBLISHED';

  const [busyId, setBusyId] = useState<string | null>(null);

  // Apelaciones: por relato, para saber si ya hay una pendiente o resuelta.
  const [appeals, setAppeals] = useState<Record<string, Appeal>>({});
  const [appealFor, setAppealFor] = useState<string | null>(null);
  const [appealDraft, setAppealDraft] = useState('');
  const [appealBusy, setAppealBusy] = useState(false);

  const [composerOpen, setComposerOpen] = useState(false);
  const [composerDraft, setComposerDraft] = useState<StoryDraftSeed | undefined>();
  const [shareStory, setShareStory] = useState<ShareStoryData | null>(null);
  const [metaStory, setMetaStory] = useState<EditableStory | null>(null);
  const [detail, setDetail] = useState<MyStory | null>(null);
  const [reader, setReader] = useState<{ id: string; title: string } | null>(null);

  const [sheet, setSheet] = useState<{ title: string; rows: SheetRow[] } | null>(null);
  const [joinReason, setJoinReason] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const [summaryHidden, setSummaryHidden] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2400);
  }, []);

  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  const loadStories = useCallback(async (status: StatusFilter, cursor?: string) => {
    if (!cursor) {
      setListError('');
      // Evita el falso estado vacío: mientras llega la primera página se
      // muestra el esqueleto y no la lista anterior de otra pestaña.
      setListLoading(true);
      setStories([]);
    }
    const result = await listMyStories({ status, cursor });

    if (!cursor) setListLoading(false);

    if (result.status !== 'ok') {
      setListError(result.message);
      if (!cursor) setStories([]);
      return;
    }

    setStories((prev) => (cursor ? [...prev, ...result.data.items] : result.data.items));
    setNextCursor(result.data.nextCursor);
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
        if (res.ok) setCharacter(await res.json());
      } catch (error) {
        console.error('Error verificando sesión', error);
      } finally {
        setLoading(false);
      }
    };

    void verify();
  }, [router]);

  const loadSaved = useCallback(async () => {
    setSavedLoading(true);
    setSavedError('');
    const result = await listSavedStories();
    setSavedLoading(false);

    if (result.status === 'ok') {
      setSaved(result.data.items);
      return;
    }

    setSavedError(result.message);
    setSaved([]);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const rawDraft = sessionStorage.getItem('creativeDraft');
    if (rawDraft) {
      try {
        const parsed = JSON.parse(rawDraft) as Record<string, unknown>;
        setComposerDraft({
          title: typeof parsed.title === 'string' ? parsed.title : undefined,
          content: typeof parsed.content === 'string' ? parsed.content : undefined,
          categories: Array.isArray(parsed.categories)
            ? parsed.categories.filter((item): item is string => typeof item === 'string')
            : undefined,
          emotions: Array.isArray(parsed.emotions)
            ? parsed.emotions.filter((item): item is string => typeof item === 'string')
            : undefined,
          tags: Array.isArray(parsed.tags)
            ? parsed.tags.filter((item): item is string => typeof item === 'string')
            : undefined,
        });
        setComposerOpen(true);
      } catch {
        /* borrador creativo inválido */
      }
      sessionStorage.removeItem('creativeDraft');
    } else if (params.get('compose') === '1') {
      setComposerOpen(true);
    }
    const requestedView = params.get('view');
    if (requestedView === 'drafts' || requestedView === 'saved' || requestedView === 'published') {
      setView(requestedView);
    }
  }, []);

  useEffect(() => {
    if (loading || guest) return;
    if (view === 'saved') {
      void loadSaved();
      return;
    }
    void loadStories(filter);
  }, [view, filter, loading, guest, loadStories, loadSaved]);

  const loadAppeals = useCallback(async () => {
    const result = await listMyAppeals({ limit: 50 });
    if (result.status !== 'ok') return;
    const map: Record<string, Appeal> = {};
    for (const appeal of result.data.items) {
      if (appeal.targetType !== 'STORY') continue;
      const current = map[appeal.targetId];
      // Nos quedamos con la apelación más reciente de cada relato.
      if (!current || appeal.createdAt > current.createdAt) {
        map[appeal.targetId] = appeal;
      }
    }
    setAppeals(map);
  }, []);

  useEffect(() => {
    if (!loading && !guest) void loadAppeals();
  }, [loading, guest, loadAppeals]);

  const openAppeal = (storyId: string) => {
    setAppealFor(storyId);
    setAppealDraft('');
  };

  const submitAppeal = async (storyId: string) => {
    const message = appealDraft.trim();
    if (message.length < APPEAL_MESSAGE_MIN_LENGTH) {
      notify(t('myStories.appeal.tooShort', { count: APPEAL_MESSAGE_MIN_LENGTH }));
      return;
    }

    setAppealBusy(true);
    const result = await createAppeal('STORY', storyId, message);
    setAppealBusy(false);

    if (result.status === 'ok') {
      setAppeals((prev) => ({ ...prev, [storyId]: result.data }));
      setAppealFor(null);
      setAppealDraft('');
      notify(t('myStories.toast.appealSent'));
      return;
    }
    notify(result.message);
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
        {
          label: t('myStories.withdrawn.title'),
          icon: 'lock',
          onClick: () => router.push('/mis-relatos/retirados'),
        },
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
      else if (route === 'explore') router.push('/explorar');
      else if (route === 'help') router.push('/ayuda');
      else if (route === 'my-stories') window.scrollTo({ top: 0, behavior: 'smooth' });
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
        setComposerOpen(true);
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
      default:
        notify(t('common.comingSoon'));
    }
  };

  const openComposer = () => {
    // v58 lleva a la pantalla «Comparte tu relato».
    router.push('/crear');
  };

  const handleCreated = () => {
    setComposerOpen(false);
    setComposerDraft(undefined);
    notify(t('myStories.toast.saved'));
    void loadStories(filter);
  };

  const toggleStatus = async (story: MyStoryListItem) => {
    setBusyId(story.id);
    const result = story.status === 'PUBLISHED' ? await unpublishStory(story.id) : await publishStory(story.id);
    setBusyId(null);

    if (result.status === 'ok') {
      notify(
        story.status === 'PUBLISHED'
          ? t('myStories.toast.unpublished')
          : t('myStories.toast.published'),
      );
      void loadStories(filter);
      return;
    }
    notify(result.message);
  };

  const confirmWithdraw = (story: MyStoryListItem) => {
    setSheet({
      title: t('myStories.withdraw.title'),
      rows: [
        {
          label: t('myStories.withdraw.keep'),
          icon: 'shield',
          onClick: () => setSheet(null),
        },
        {
          label: t('myStories.withdraw.confirm'),
          icon: 'lock',
          danger: true,
          onClick: () => void withdraw(story),
        },
      ],
    });
  };

  const confirmDelete = (story: MyStoryListItem) => {
    setSheet({
      title: t('myStories.deleteDraft.title'),
      rows: [
        {
          label: t('myStories.deleteDraft.keep'),
          icon: 'shield',
          onClick: () => setSheet(null),
        },
        {
          label: t('myStories.deletePermanently'),
          icon: 'trash',
          danger: true,
          onClick: () => void remove(story),
        },
      ],
    });
  };

  const withdraw = async (story: MyStoryListItem) => {
    setBusyId(story.id);
    const result = await withdrawStory(story.id);
    setBusyId(null);

    if (result.status === 'ok') {
      setStories((prev) => prev.filter((item) => item.id !== story.id));
      notify(t('myStories.toast.withdrawn'));
      return;
    }
    notify(result.message);
  };

  const remove = async (story: MyStoryListItem) => {
    setBusyId(story.id);
    const result = await deleteStory(story.id);
    setBusyId(null);

    if (result.status === 'ok') {
      setStories((prev) => prev.filter((item) => item.id !== story.id));
      notify(t('myStories.toast.deleted'));
      return;
    }
    notify(result.message);
  };

  const toggleFeatured = async (story: MyStoryListItem) => {
    setBusyId(story.id);
    const result = story.featuredAt ? await unfeatureStory(story.id) : await featureStory(story.id);
    setBusyId(null);

    if (result.status === 'ok') {
      notify(
        story.featuredAt
          ? t('myStories.toast.unfeatured')
          : t('myStories.toast.featured'),
      );
      void loadStories(filter);
      return;
    }
    notify(result.message);
  };

  // Igual que v58: abre «Comparte tu relato» con la continuación ya preparada.
  const continueStory = (story: MyStoryListItem) => {
    router.push(`/crear?continuar=${encodeURIComponent(story.id)}`);
  };

  const openDetail = async (story: MyStoryListItem) => {
    const result = await getMyStory(story.id);

    if (result.status === 'ok') {
      setDetail(result.data);
      return;
    }
    notify(result.message);
  };

  const handleMetaSaved = () => {
    setMetaStory(null);
    notify(t('feed.toast.changesSaved'));
    void loadStories(filter);
  };

  const openStoryMenu = (story: MyStoryListItem) => {
    const rows: SheetRow[] = [
      ...(story.status === 'PUBLISHED'
        ? [{ label: t('myStories.menu.continue'), icon: 'book' as const, onClick: () => continueStory(story) }]
        : []),
      {
        label: t('myStories.menu.fullHistory'),
        icon: 'book',
        onClick: () => void openDetail(story),
      },
      {
        label: t('post.menu.edit'),
        icon: 'edit',
        onClick: () =>
          setMetaStory({
            id: story.id,
            title: story.title,
            visibility: story.visibility,
            categories: story.categories,
            emotions: story.emotions,
            tags: story.tags,
            language: story.language,
            countryCode: story.countryCode,
            visualCardTheme: story.visualCardTheme,
            contentWarning: story.contentWarning,
            musicLabel: story.musicLabel,
            externalShare: story.externalShare,
            guestReadable: story.guestReadable,
          }),
      },
      ...(story.status === 'PUBLISHED'
        ? [
            {
              label: t('post.menu.share'),
              icon: 'share' as const,
              onClick: () =>
                setShareStory({
                  id: story.id,
                  title: story.title,
                  text: story.opening?.content ?? '',
                  author: character?.name ?? 'Withyouly',
                  initials: initialsOf(character?.name),
                  category: story.categories[0],
                  externalShare: story.externalShare,
                  guestReadable: story.guestReadable,
                  format: story.opening?.audioUrl
                    ? t('share.format.audio')
                    : story.visualCardTheme
                      ? t('share.format.visualCard')
                      : t('share.format.written'),
                }),
            },
          ]
        : []),
      {
        label: t('myStories.menu.transform'),
        icon: 'sparkle',
        onClick: () => router.push(`/transformar?source=${encodeURIComponent(story.id)}`),
      },
      {
        label: story.featuredAt ? t('myStories.menu.unfeature') : t('myStories.menu.feature'),
        icon: 'sparkle',
        onClick: () => void toggleFeatured(story),
      },
    ];

    if (story.status === 'PUBLISHED') {
      rows.push({
        label: t('myStories.menu.open'),
        icon: 'globe',
        onClick: () => router.push(`/relato/${story.id}`),
      });
    }

    if (isAppealable(story.status)) {
      if (!appeals[story.id]) {
        rows.push({
          label: t('myStories.menu.appeal'),
          icon: 'flag',
          onClick: () => openAppeal(story.id),
        });
      }
    } else {
      rows.push({
        label: story.status === 'PUBLISHED' ? t('myStories.menu.unpublish') : t('myStories.menu.publish'),
        icon: story.status === 'PUBLISHED' ? 'lock' : 'globe',
        onClick: () => void toggleStatus(story),
      });
    }

    if (story.status === 'PUBLISHED') {
      rows.push({
        label: t('myStories.menu.withdraw'),
        icon: 'lock',
        danger: true,
        onClick: () => confirmWithdraw(story),
      });
    } else if (story.status === 'DRAFT') {
      rows.push({
        label: t('myStories.menu.delete'),
        icon: 'trash',
        danger: true,
        onClick: () => confirmDelete(story),
      });
    }

    setSheet({ title: story.title, rows });
  };

  const removeSaved = async (storyId: string) => {
    const result = await unsaveStory(storyId);
    if (result.status === 'ok') {
      setSaved((prev) => prev.filter((item) => item.id !== storyId));
      return;
    }
    notify(result.message);
  };

  if (guest) {
    return (
      <WyFrame
        characterInitials=""
        activeRoute="my-stories"
        className="feed-home"
        guestShell
        onNavigate={navigate}
        toast={toast}
        publicView
        showAccess
        onJoin={() => setJoinReason(t('join.generalTitle'))}
        onCreate={() => setJoinReason(t('join.generalTitle'))}
        overlay={
          joinReason ? (
            <JoinPrompt returnTo="/mis-relatos" reason={joinReason} onClose={() => setJoinReason(null)} />
          ) : null
        }
        rightRail={<GuestInvite onJoin={() => setJoinReason(t('join.generalTitle'))} />}
      >
        <section className="screen my-stories-page guest-preview">
          <div className="guest-preview-heading">
            <span className="guest-view-label">
              <Icon name="eye" /> {t('myStories.guest.label')}
            </span>
            <h1>{t('nav.myStories')}</h1>
            <p>{t('myStories.guest.p1')}</p>
            <p className="muted">{t('myStories.guest.p2')}</p>
          </div>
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

  return (
    <WyFrame
      characterInitials={initialsOf(character?.name)}
      avatarUrl={character?.avatarUrl}
      // En v58, Borradores y Guardados son rutas propias sin entrada activa en el menú.
      activeRoute={view === 'published' ? 'my-stories' : 'character'}
      className="feed-home"
      onNavigate={navigate}
      onOpenAccount={openAccount}
      toast={toast}
      overlay={
        shareStory ? (
          <ShareStoryModal story={shareStory} onClose={() => setShareStory(null)} onNotify={notify} />
        ) : composerOpen ? (
          <StoryComposer
            initialDraft={composerDraft}
            onClose={() => {
              setComposerOpen(false);
              setComposerDraft(undefined);
            }}
            onCreated={handleCreated}
          />
        ) : metaStory ? (
          <StoryMetaModal story={metaStory} onClose={() => setMetaStory(null)} onSaved={handleMetaSaved} />
        ) : detail ? (
          <StoryDetailModal
            story={detail}
            onClose={() => setDetail(null)}
            onChanged={() => void loadStories(filter)}
          />
        ) : reader ? (
          <StoryViewer
            storyId={reader.id}
            title={reader.title}
            onClose={() => setReader(null)}
          />
        ) : null
      }
      sheet={sheet ? <Sheet title={sheet.title} rows={sheet.rows} onClose={() => setSheet(null)} /> : null}
      rightRail={
        <RightRail
          summaryHidden={summaryHidden}
          onToggleSummary={() => setSummaryHidden((value) => !value)}
          onMood={() => router.push('/mi-estado')}
        />
      }
    >
      <section className="screen my-stories-page">
        {view === 'published' ? (
          <>
            <div className="screen-heading">
              <div>
                <h1>{t('nav.myStories')}</h1>
                <p>{t('myStories.subtitle')}</p>
              </div>
              <button className="secondary" type="button" onClick={openComposer}>
                {t('myStories.newStory')}
              </button>
            </div>

            <button
              className="text-link"
              type="button"
              onClick={() => router.push('/mis-relatos/retirados')}
            >
              {t('myStories.viewWithdrawn')}
            </button>

            <div className="segmented my-stories-tabs">
              {VIEWS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={view === item.id ? 'active' : undefined}
                  aria-current={view === item.id ? 'page' : undefined}
                  onClick={() => setView(item.id)}
                >
                  {t(item.labelKey)}
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="screen-back">
            <button className="ghost" type="button" onClick={() => setView('published')}>
              ← {t('nav.myStories')}
            </button>
            <div>
              <h1>{t(VIEW_HEADINGS[view].titleKey)}</h1>
              <p>{t(VIEW_HEADINGS[view].hintKey)}</p>
            </div>
          </div>
        )}

        {loading || listLoading ? <SkeletonList count={3} /> : null}

        {!loading && view !== 'saved' && listError ? (
          <div className="auth-error" role="alert">
            {listError}
            <button
              className="text-link"
              type="button"
              onClick={() => void loadStories(filter)}
              style={{ marginLeft: 8 }}
            >
              {t('common.retry')}
            </button>
          </div>
        ) : null}

        {!loading && view === 'saved' && savedError ? (
          <div className="auth-error" role="alert">
            {savedError}
            <button
              className="text-link"
              type="button"
              onClick={() => void loadSaved()}
              style={{ marginLeft: 8 }}
            >
              {t('common.retry')}
            </button>
          </div>
        ) : null}

        {!loading && !listLoading && view !== 'saved' && !listError && stories.length === 0 ? (
          <div className="empty-state">
            <h2>
              {view === 'drafts' ? t('myStories.empty.draftsTitle') : t('myStories.empty.publishedTitle')}
            </h2>
            <p>
              {view === 'drafts'
                ? t('myStories.empty.draftsCopy')
                : t('myStories.empty.publishedCopy')}
            </p>
            <button className="secondary" type="button" onClick={openComposer}>
              {t('feed.composer')}
            </button>
          </div>
        ) : null}

        {!loading && view === 'saved' && !savedLoading && !savedError && saved.length === 0 ? (
          <section className="empty-state card">
            <span>
              <Icon name="bookmark" />
            </span>
            <h2>{t('myStories.empty.savedTitle')}</h2>
            <p>{t('myStories.empty.savedCopy')}</p>
            <button className="secondary" type="button" onClick={() => router.push('/feed')}>
              {t('myStories.empty.exploreFeed')}
            </button>
          </section>
        ) : null}

        {!loading && view === 'saved' && savedLoading ? (
          <SkeletonList count={2} />
        ) : null}

        {view === 'drafts' && stories.length > 0
          ? stories.map((story) => (
              <article key={story.id} className="draft-card card">
                <div>
                  <span className="status-pill">{t('common.draft')}</span>
                  <h2>{story.title || t('myStories.untitled')}</h2>
                  <p>
                    {story.opening?.audioUrl
                      ? t('myStories.format.audio')
                      : story.visualCardTheme
                        ? t('share.format.visualCard')
                        : t('myStories.format.text')}{' '}
                    · {draftDate(story.updatedAt, localeFor(language))}
                  </p>
                </div>
                <div>
                  <button className="secondary" type="button" onClick={() => void openDetail(story)}>
                    {t('myStories.continue')}
                  </button>
                  <button
                    className="ghost danger"
                    type="button"
                    disabled={busyId === story.id}
                    onClick={() => confirmDelete(story)}
                  >
                    {t('myStories.deleteButton')}
                  </button>
                </div>
              </article>
            ))
          : null}

        {view === 'published' && stories.length > 0 ? (
          <div className="story-list my-story-list">
            {stories.map((story) => (
              <article key={story.id} className="story-row card my-story-card">
                <div className="my-story-line">
                  <div>
                    {story.categories[0] ? <span className="tag">{story.categories[0]}</span> : null}
                    <h3>
                      <button
                        className="story-title-button"
                        type="button"
                        onClick={() => setReader({ id: story.id, title: story.title })}
                      >
                        {story.title}
                      </button>
                    </h3>
                    <p>
                      {timeAgo(t, story.createdAt)} ·{' '}
                      {t('post.commentCount', { count: story.commentCount })}
                    </p>
                    {isAppealable(story.status) ? (
                      <span className="my-story-note">{t(statusKey(story.status))}</span>
                    ) : null}
                    {appeals[story.id] ? (
                      <span className="my-story-note">{t(APPEAL_STATUS_KEYS[appeals[story.id].status])}</span>
                    ) : null}
                  </div>

                  <div className="story-row-actions">
                    <button
                      className="secondary"
                      type="button"
                      onClick={() => setReader({ id: story.id, title: story.title })}
                    >
                      {t('myStories.menu.continue')}
                    </button>
                    <button
                      className="icon-btn"
                      type="button"
                      disabled={busyId === story.id}
                      onClick={() => openStoryMenu(story)}
                      aria-label={t('post.moreOptions')}
                    >
                      <Icon name="more" />
                    </button>
                  </div>
                </div>

                {appealFor === story.id ? (
                  <div className="appeal-block">
                    {appeals[story.id] ? (
                      <div className="appeal-status">
                        <strong>{t(APPEAL_STATUS_KEYS[appeals[story.id].status])}</strong>
                        <p className="muted small" style={{ margin: '4px 0 0' }}>
                          {appeals[story.id].message}
                        </p>
                        {appeals[story.id].resolutionNote ? (
                          <p className="muted small" style={{ margin: '4px 0 0' }}>
                            {t('myStories.appeal.reply', { note: appeals[story.id].resolutionNote ?? '' })}
                          </p>
                        ) : null}
                      </div>
                    ) : (
                      <div className="appeal-form">
                        <label className="field-label" htmlFor={`appeal-${story.id}`}>
                          {t('myStories.appeal.label')}
                        </label>
                        <textarea
                          id={`appeal-${story.id}`}
                          className="field"
                          rows={3}
                          maxLength={APPEAL_MESSAGE_MAX_LENGTH}
                          value={appealDraft}
                          onChange={(event) => setAppealDraft(event.target.value)}
                          placeholder={t('myStories.appeal.placeholder')}
                        />
                        <div className="appeal-actions">
                          <button
                            className="primary"
                            type="button"
                            disabled={appealBusy}
                            onClick={() => void submitAppeal(story.id)}
                          >
                            {appealBusy ? t('myStories.appeal.sending') : t('myStories.appeal.submit')}
                          </button>
                          <button
                            className="text-link"
                            type="button"
                            disabled={appealBusy}
                            onClick={() => {
                              setAppealFor(null);
                              setAppealDraft('');
                            }}
                          >
                            {t('common.cancel')}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        ) : null}

        {view === 'saved' && saved.length > 0 ? (
          <div className="story-list my-story-list">
            {saved.map((item) => (
              <article key={item.id} className="story-row card my-story-card">
                <div className="my-story-line">
                  <div>
                    <h3>
                      <button
                        className="story-title-button"
                        type="button"
                        onClick={() => router.push(`/relato/${item.id}`)}
                      >
                        {item.title}
                      </button>
                    </h3>
                    <p>
                      {item.author?.name ?? t('post.story')} ·{' '}
                      {t('myStories.savedOn', { date: formatDate(item.savedAt, localeFor(language)) })}
                    </p>
                  </div>
                  <div className="story-row-actions">
                    <button className="secondary" type="button" onClick={() => router.push(`/relato/${item.id}`)}>
                      {t('myStories.readStory')}
                    </button>
                    <button
                      className="icon-btn"
                      type="button"
                      onClick={() => void removeSaved(item.id)}
                      aria-label={t('post.menu.unsave')}
                    >
                      <Icon name="trash" />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : null}
        {view !== 'saved' && nextCursor ? (
          <div>
            <button
              className="btn-outline"
              type="button"
              disabled={loadingMore}
              onClick={() => {
                setLoadingMore(true);
                void loadStories(filter, nextCursor).finally(() => setLoadingMore(false));
              }}
            >
              {loadingMore ? t('common.loading') : t('myStories.loadMore')}
            </button>
          </div>
        ) : null}
      </section>
    </WyFrame>
  );
}
