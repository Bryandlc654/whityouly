'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { API_URL } from '@/lib/api';
import { ensureAccessToken, authFetch, logout as endSession, tokenStorage } from '@/lib/auth';
import type { CharacterSummary } from '@/components/feed/types';
import WyFrame, { type WyRoute } from '@/components/wy/Shell';
import RightRail from '@/components/wy/RightRail';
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

type StatusFilter = 'DRAFT' | 'PUBLISHED';
type StoryView = 'published' | 'drafts' | 'saved';

// Estados en los que un relato propio está oculto (moderado) y, por tanto, se
// puede apelar. Coincide con las condiciones del backend.
const APPEALABLE_STATUSES: StoryStatus[] = ['HIDDEN', 'MODERATED', 'REPORTED'];

function isAppealable(status: StoryStatus): boolean {
  return APPEALABLE_STATUSES.includes(status);
}

function statusLabel(status: StoryStatus): string {
  if (status === 'PUBLISHED') return 'Publicado';
  if (status === 'WITHDRAWN') return 'Retirado';
  if (status === 'HIDDEN' || status === 'MODERATED' || status === 'REPORTED') return 'Oculto por moderación';
  return 'Borrador';
}

const APPEAL_STATUS_LABELS: Record<Appeal['status'], string> = {
  PENDING: 'Apelación en revisión',
  ACCEPTED: 'Apelación aceptada',
  REJECTED: 'Apelación rechazada',
};

const VIEWS: { id: StoryView; label: string }[] = [
  { id: 'published', label: 'Publicados' },
  { id: 'drafts', label: 'Borradores' },
  { id: 'saved', label: 'Guardados' },
];

function initialsOf(name?: string | null) {
  if (!name) return '?';
  return name.trim().slice(0, 2).toUpperCase();
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

/** Igual que v58: «Hace 4 días», «Hace 3 semanas». */
function relativeTime(value: string): string {
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return '';
  const minutes = Math.max(0, Math.round((Date.now() - time) / 60_000));
  const unit = (n: number, one: string, many: string) => `Hace ${n} ${n === 1 ? one : many}`;
  if (minutes < 1) return 'Ahora';
  if (minutes < 60) return unit(minutes, 'minuto', 'minutos');
  const hours = Math.round(minutes / 60);
  if (hours < 24) return unit(hours, 'hora', 'horas');
  const days = Math.round(hours / 24);
  if (days < 7) return unit(days, 'día', 'días');
  const weeks = Math.round(days / 7);
  if (weeks < 5) return unit(weeks, 'semana', 'semanas');
  const months = Math.round(days / 30);
  if (months < 12) return unit(months, 'mes', 'meses');
  return unit(Math.round(days / 365), 'año', 'años');
}

/** Fecha corta de los borradores de v58 (toLocaleDateString es-PE). */
function draftDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('es-PE', { timeZone: 'America/Lima' });
}

const VIEW_HEADINGS: Record<Exclude<StoryView, 'published'>, { title: string; hint: string }> = {
  drafts: { title: 'Borradores', hint: 'Solo tú puedes verlos hasta que decidas publicar.' },
  saved: { title: 'Relatos guardados', hint: 'Esta lista es privada y solo está disponible para ti.' },
};


export default function MyStoriesPage() {
  const router = useRouter();

  const [character, setCharacter] = useState<CharacterSummary | null>(null);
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
        router.replace('/login');
        return;
      }

      try {
        const res = await authFetch(`${API_URL}/characters/me`);
        if (res.status === 401) {
          tokenStorage.clear();
          router.replace('/login');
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
    if (loading) return;
    if (view === 'saved') {
      void loadSaved();
      return;
    }
    void loadStories(filter);
  }, [view, filter, loading, loadStories, loadSaved]);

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
    if (!loading) void loadAppeals();
  }, [loading, loadAppeals]);

  const openAppeal = (storyId: string) => {
    setAppealFor(storyId);
    setAppealDraft('');
  };

  const submitAppeal = async (storyId: string) => {
    const message = appealDraft.trim();
    if (message.length < APPEAL_MESSAGE_MIN_LENGTH) {
      notify(`Cuéntanos un poco más (mínimo ${APPEAL_MESSAGE_MIN_LENGTH} caracteres).`);
      return;
    }

    setAppealBusy(true);
    const result = await createAppeal('STORY', storyId, message);
    setAppealBusy(false);

    if (result.status === 'ok') {
      setAppeals((prev) => ({ ...prev, [storyId]: result.data }));
      setAppealFor(null);
      setAppealDraft('');
      notify('Apelación enviada. La revisaremos pronto.');
      return;
    }
    notify(result.message);
  };

  const logout = useCallback(async () => {
    await endSession();
    router.push('/login');
  }, [router]);

  const openAccount = () => {
    setSheet({
      title: 'Tu cuenta',
      rows: [
        { label: 'Ir al Feed', icon: 'home', onClick: () => router.push('/feed') },
        {
          label: 'Relatos retirados',
          icon: 'lock',
          onClick: () => router.push('/mis-relatos/retirados'),
        },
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
        notify('Esta sección llega con los próximos módulos.');
    }
  };

  const openComposer = () => {
    // v58 lleva a la pantalla «Comparte tu relato».
    router.push('/crear');
  };

  const handleCreated = () => {
    setComposerOpen(false);
    setComposerDraft(undefined);
    notify('Tu relato se guardó.');
    void loadStories(filter);
  };

  const toggleStatus = async (story: MyStoryListItem) => {
    setBusyId(story.id);
    const result = story.status === 'PUBLISHED' ? await unpublishStory(story.id) : await publishStory(story.id);
    setBusyId(null);

    if (result.status === 'ok') {
      notify(story.status === 'PUBLISHED' ? 'Relato vuelto a borrador.' : 'Relato publicado.');
      void loadStories(filter);
      return;
    }
    notify(result.message);
  };

  const confirmWithdraw = (story: MyStoryListItem) => {
    setSheet({
      title: '¿Retirar este relato?',
      rows: [
        {
          label: 'Conservar relato',
          icon: 'shield',
          onClick: () => setSheet(null),
        },
        {
          label: 'Retirar y permitir restauración',
          icon: 'lock',
          danger: true,
          onClick: () => void withdraw(story),
        },
      ],
    });
  };

  const confirmDelete = (story: MyStoryListItem) => {
    setSheet({
      title: '¿Eliminar este borrador?',
      rows: [
        {
          label: 'Conservar borrador',
          icon: 'shield',
          onClick: () => setSheet(null),
        },
        {
          label: 'Eliminar definitivamente',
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
      notify('Relato retirado. Puedes restaurarlo desde “Relatos retirados”.');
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
      notify('Borrador eliminado definitivamente.');
      return;
    }
    notify(result.message);
  };

  const toggleFeatured = async (story: MyStoryListItem) => {
    setBusyId(story.id);
    const result = story.featuredAt ? await unfeatureStory(story.id) : await featureStory(story.id);
    setBusyId(null);

    if (result.status === 'ok') {
      notify(story.featuredAt ? 'Quitado de las destacadas.' : 'Relato destacado en tu perfil.');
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
    notify('Cambios guardados.');
    void loadStories(filter);
  };

  const openStoryMenu = (story: MyStoryListItem) => {
    const rows: SheetRow[] = [
      ...(story.status === 'PUBLISHED'
        ? [{ label: 'Continuar relato', icon: 'book' as const, onClick: () => continueStory(story) }]
        : []),
      {
        label: 'Ver historia completa',
        icon: 'book',
        onClick: () => void openDetail(story),
      },
      {
        label: 'Editar relato',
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
              label: 'Compartir relato',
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
                    ? 'Audio con transcripción'
                    : story.visualCardTheme
                      ? 'Tarjeta visual'
                      : 'Relato escrito',
                }),
            },
          ]
        : []),
      {
        label: 'Transformar en borrador creativo',
        icon: 'sparkle',
        onClick: () => router.push(`/transformar?source=${encodeURIComponent(story.id)}`),
      },
      {
        label: story.featuredAt ? 'Quitar de destacados' : 'Destacar en mi perfil',
        icon: 'sparkle',
        onClick: () => void toggleFeatured(story),
      },
    ];

    if (story.status === 'PUBLISHED') {
      rows.push({ label: 'Abrir relato publicado', icon: 'globe', onClick: () => router.push(`/relato/${story.id}`) });
    }

    if (isAppealable(story.status)) {
      if (!appeals[story.id]) {
        rows.push({ label: 'Apelar decisión', icon: 'flag', onClick: () => openAppeal(story.id) });
      }
    } else {
      rows.push({
        label: story.status === 'PUBLISHED' ? 'Volver a borrador' : 'Publicar relato',
        icon: story.status === 'PUBLISHED' ? 'lock' : 'globe',
        onClick: () => void toggleStatus(story),
      });
    }

    if (story.status === 'PUBLISHED') {
      rows.push({
        label: 'Retirar relato',
        icon: 'lock',
        danger: true,
        onClick: () => confirmWithdraw(story),
      });
    } else if (story.status === 'DRAFT') {
      rows.push({
        label: 'Eliminar borrador',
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

  return (
    <WyFrame
      characterInitials={initialsOf(character?.name)}
      avatarUrl={character?.avatarUrl}
      // En v58, Borradores y Guardados son rutas propias sin entrada activa en el menú.
      activeRoute={view === 'published' ? 'my-stories' : 'character'}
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
                <h1>Mis relatos</h1>
                <p>Puedes volver, editar o continuar cuando lo necesites.</p>
              </div>
              <button className="secondary" type="button" onClick={openComposer}>
                Nuevo relato
              </button>
            </div>

            <button
              className="text-link"
              type="button"
              onClick={() => router.push('/mis-relatos/retirados')}
            >
              Ver relatos retirados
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
                  {item.label}
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="screen-back">
            <button className="ghost" type="button" onClick={() => setView('published')}>
              ← Mis relatos
            </button>
            <div>
              <h1>{VIEW_HEADINGS[view].title}</h1>
              <p>{VIEW_HEADINGS[view].hint}</p>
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
              Reintentar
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
              Reintentar
            </button>
          </div>
        ) : null}

        {!loading && !listLoading && view !== 'saved' && !listError && stories.length === 0 ? (
          <div className="empty-state">
            <h2>{view === 'drafts' ? 'No tienes borradores' : 'Todavía no has publicado relatos'}</h2>
            <p>
              {view === 'drafts'
                ? 'Lo que escribas se conservará aquí hasta que lo publiques.'
                : 'Comparte lo que necesitas sacar de tu pecho. Puedes guardarlo en privado y decidir después.'}
            </p>
            <button className="secondary" type="button" onClick={openComposer}>
              Comparte tu relato
            </button>
          </div>
        ) : null}

        {!loading && view === 'saved' && !savedLoading && !savedError && saved.length === 0 ? (
          <section className="empty-state card">
            <span>
              <Icon name="bookmark" />
            </span>
            <h2>Aún no guardaste relatos</h2>
            <p>Usa “Guardar” en cualquier relato para volver a él después.</p>
            <button className="secondary" type="button" onClick={() => router.push('/feed')}>
              Explorar el feed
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
                  <span className="status-pill">Borrador</span>
                  <h2>{story.title || 'Relato sin título'}</h2>
                  <p>
                    {story.opening?.audioUrl ? 'Audio' : story.visualCardTheme ? 'Tarjeta visual' : 'Texto'} ·{' '}
                    {draftDate(story.updatedAt)}
                  </p>
                </div>
                <div>
                  <button className="secondary" type="button" onClick={() => void openDetail(story)}>
                    Continuar
                  </button>
                  <button
                    className="ghost danger"
                    type="button"
                    disabled={busyId === story.id}
                    onClick={() => confirmDelete(story)}
                  >
                    Eliminar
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
                      {relativeTime(story.createdAt)} · {story.commentCount}{' '}
                      {story.commentCount === 1 ? 'comentario' : 'comentarios'}
                    </p>
                    {isAppealable(story.status) ? (
                      <span className="my-story-note">{statusLabel(story.status)}</span>
                    ) : null}
                    {appeals[story.id] ? (
                      <span className="my-story-note">{APPEAL_STATUS_LABELS[appeals[story.id].status]}</span>
                    ) : null}
                  </div>

                  <div className="story-row-actions">
                    <button
                      className="secondary"
                      type="button"
                      onClick={() => setReader({ id: story.id, title: story.title })}
                    >
                      Leer completo
                    </button>
                    <button
                      className="icon-btn"
                      type="button"
                      disabled={busyId === story.id}
                      onClick={() => openStoryMenu(story)}
                      aria-label="Más opciones del relato"
                    >
                      <Icon name="more" />
                    </button>
                  </div>
                </div>

                {appealFor === story.id ? (
                  <div className="appeal-block">
                    {appeals[story.id] ? (
                      <div className="appeal-status">
                        <strong>{APPEAL_STATUS_LABELS[appeals[story.id].status]}</strong>
                        <p className="muted small" style={{ margin: '4px 0 0' }}>
                          {appeals[story.id].message}
                        </p>
                        {appeals[story.id].resolutionNote ? (
                          <p className="muted small" style={{ margin: '4px 0 0' }}>
                            Respuesta de moderación: {appeals[story.id].resolutionNote}
                          </p>
                        ) : null}
                      </div>
                    ) : (
                      <div className="appeal-form">
                        <label className="field-label" htmlFor={`appeal-${story.id}`}>
                          Cuéntanos por qué deberíamos revisarlo
                        </label>
                        <textarea
                          id={`appeal-${story.id}`}
                          className="field"
                          rows={3}
                          maxLength={APPEAL_MESSAGE_MAX_LENGTH}
                          value={appealDraft}
                          onChange={(event) => setAppealDraft(event.target.value)}
                          placeholder="Explica por qué tu relato no incumple las normas de la comunidad."
                        />
                        <div className="appeal-actions">
                          <button
                            className="primary"
                            type="button"
                            disabled={appealBusy}
                            onClick={() => void submitAppeal(story.id)}
                          >
                            {appealBusy ? 'Enviando…' : 'Enviar apelación'}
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
                            Cancelar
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
                      {item.author?.name ?? 'Relato'} · Guardado el {formatDate(item.savedAt)}
                    </p>
                  </div>
                  <div className="story-row-actions">
                    <button className="secondary" type="button" onClick={() => router.push(`/relato/${item.id}`)}>
                      Leer relato
                    </button>
                    <button
                      className="icon-btn"
                      type="button"
                      onClick={() => void removeSaved(item.id)}
                      aria-label="Quitar de guardados"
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
              {loadingMore ? 'Cargando…' : 'Ver más'}
            </button>
          </div>
        ) : null}
      </section>
    </WyFrame>
  );
}
