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
import {
  deleteStory,
  listWithdrawnStories,
  restoreStory,
  type MyStoryListItem,
} from '@/lib/stories';
import { SkeletonList } from '@/components/wy/PageSkeleton';
import { useI18n } from '@/components/providers/I18nProvider';
import { localeFor } from '@/lib/i18n/format';

function initialsOf(name?: string | null) {
  if (!name) return '?';
  return name.trim().slice(0, 2).toUpperCase();
}

function formatDate(value: string | null, locale: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export default function WithdrawnStoriesPage() {
  const router = useRouter();
  const { t, language } = useI18n();

  const [character, setCharacter] = useState<CharacterSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [stories, setStories] = useState<MyStoryListItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [sheet, setSheet] = useState<{ title: string; rows: SheetRow[] } | null>(null);
  const [toast, setToast] = useState('');
  const [summaryHidden, setSummaryHidden] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2400);
  }, []);

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );

  const load = useCallback(async (cursor?: string) => {
    if (!cursor) setListError('');

    const result = await listWithdrawnStories({ cursor });

    if (result.status === 'ok') {
      setStories((prev) => (cursor ? [...prev, ...result.data.items] : result.data.items));
      setNextCursor(result.data.nextCursor);
      return;
    }

    setListError(result.message);
    if (!cursor) setStories([]);
  }, []);

  useEffect(() => {
    const verify = async () => {
      if (!(await ensureAccessToken())) {
        router.replace('/login');
        return;
      }

      try {
        const response = await authFetch(`${API_URL}/characters/me`);

        if (response.status === 401) {
          tokenStorage.clear();
          router.replace('/login');
          return;
        }

        if (response.status === 404) {
          router.replace('/onboarding');
          return;
        }

        if (response.ok) {
          setCharacter(await response.json());
        }

        await load();
      } catch {
        setListError('myStories.withdrawnLoadError');
      } finally {
        setLoading(false);
      }
    };

    void verify();
  }, [router, load]);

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
        {
          label: t('accountMenu.editProfile'),
          icon: 'edit',
          onClick: () => router.push('/perfil/editar'),
        },
        { label: t('accountMenu.myReports'), icon: 'flag', onClick: () => router.push('/mis-reportes') },
        { label: t('accountMenu.helpSupport'), icon: 'mail', onClick: () => router.push('/soporte') },
        {
          label: t('nav.settings'),
          icon: 'settings',
          onClick: () => router.push('/cuenta'),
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
      case 'following':
        router.push('/siguiendo');
        break;
      case 'profile':
        router.push('/cuenta');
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

  const restore = async (story: MyStoryListItem) => {
    setBusyId(story.id);
    const result = await restoreStory(story.id);
    setBusyId(null);

    if (result.status === 'ok') {
      setStories((prev) => prev.filter((item) => item.id !== story.id));
      notify(t('myStories.toast.restored'));
      return;
    }

    notify(result.message);
  };

  const confirmDelete = (story: MyStoryListItem) => {
    setSheet({
      title: t('myStories.withdrawn.deleteTitle'),
      rows: [
        {
          label: t('myStories.withdrawn.keep'),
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

  const remove = async (story: MyStoryListItem) => {
    setBusyId(story.id);
    const result = await deleteStory(story.id);
    setBusyId(null);

    if (result.status === 'ok') {
      setStories((prev) => prev.filter((item) => item.id !== story.id));
      notify(t('myStories.toast.deletedPermanently'));
      return;
    }

    notify(result.message);
  };

  return (
    <WyFrame
      characterInitials={initialsOf(character?.name)}
      avatarUrl={character?.avatarUrl}
      activeRoute="my-stories"
      onNavigate={navigate}
      onOpenAccount={openAccount}
      toast={toast}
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
        <div className="welcome-row">
          <div>
            <button className="ghost" type="button" onClick={() => router.push('/mis-relatos')}>
              ← {t('nav.myStories')}
            </button>
            <h1>{t('myStories.withdrawn.title')}</h1>
            <p className="muted small">
              {t('myStories.withdrawn.subtitle')}
            </p>
          </div>
        </div>

        {loading ? <SkeletonList count={2} /> : null}

        {!loading && listError ? (
          <div className="auth-error" role="alert">
            {t(listError)}
            <button
              className="text-link"
              type="button"
              style={{ marginLeft: 8 }}
              onClick={() => void load()}
            >
              {t('common.retry')}
            </button>
          </div>
        ) : null}

        {!loading && !listError && stories.length === 0 ? (
          <div className="empty card">
            <div className="empty-icon">
              <Icon name="lock" />
            </div>
            <h2>{t('myStories.withdrawn.emptyTitle')}</h2>
            <p>{t('myStories.withdrawn.emptyCopy')}</p>
            <button
              className="primary"
              type="button"
              style={{ padding: '12px 18px' }}
              onClick={() => router.push('/mis-relatos')}
            >
              {t('myStories.withdrawn.backToStories')}
            </button>
          </div>
        ) : null}

        {stories.length > 0 ? (
          <div className="story-list">
            {stories.map((story) => (
              <article key={story.id} className="card story-row">
                <div className="story-row-head">
                  <h2>{story.title}</h2>
                  <span className="status-pill featured">{t('myStories.status.withdrawn')}</span>
                </div>

                <p className="story-row-meta">
                  <Icon name="lock" />
                  <span>
                    {t('myStories.withdrawnOn', {
                      date: formatDate(story.withdrawnAt, localeFor(language)),
                    })}
                  </span>
                  <span className="dot" aria-hidden />
                  <span>
                    {t(story.stageCount === 1 ? 'story.stages.one' : 'story.stages.many', {
                      count: story.stageCount,
                    })}
                  </span>
                  <span className="dot" aria-hidden />
                  <span>{t('post.commentCount', { count: story.commentCount })}</span>
                </p>

                <div className="story-row-actions">
                  <button
                    className="action-link"
                    type="button"
                    disabled={busyId === story.id}
                    onClick={() => void restore(story)}
                  >
                    <Icon name="globe" /> {t('myStories.restore')}
                  </button>
                  <button
                    className="action-link danger"
                    type="button"
                    disabled={busyId === story.id}
                    onClick={() => confirmDelete(story)}
                  >
                    <Icon name="trash" /> {t('myStories.deletePermanently')}
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : null}

        {nextCursor ? (
          <div>
            <button
              className="btn-outline"
              type="button"
              disabled={loadingMore}
              onClick={() => {
                if (!nextCursor || loadingMore) return;
                setLoadingMore(true);
                void load(nextCursor).finally(() => setLoadingMore(false));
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
