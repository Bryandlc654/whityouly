'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { API_URL } from '@/lib/api';
import { ensureAccessToken, authFetch, logout as endSession, tokenStorage } from '@/lib/auth';
import type { CharacterSummary } from '@/components/feed/types';
import Avatar from '@/components/wy/Avatar';
import WyFrame, { type WyRoute } from '@/components/wy/Shell';
import RightRail from '@/components/wy/RightRail';
import GuestPreview from '@/components/wy/GuestPreview';
import { Sheet, type SheetRow } from '@/components/wy/Overlays';
import {
  listFollowing,
  unfollowCharacter,
  whatIFollow,
  type FollowedCharacter,
  type WhatIFollow,
} from '@/lib/follows';
import { unfollowStory } from '@/lib/interactions';
import PageSkeleton from '@/components/wy/PageSkeleton';
import { useI18n } from '@/components/providers/I18nProvider';

type FollowingTab = 'authors' | 'stories';

function initialsOf(name?: string | null) {
  if (!name) return '?';
  return name.trim().slice(0, 2).toUpperCase();
}

export default function FollowingPage() {
  const router = useRouter();
  const { t } = useI18n();

  const [character, setCharacter] = useState<CharacterSummary | null>(null);
  const [guest, setGuest] = useState(false);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<FollowingTab>('authors');

  const [following, setFollowing] = useState<FollowedCharacter[]>([]);
  const [sigo, setSigo] = useState<WhatIFollow | null>(null);
  const [error, setError] = useState('');
  const [busyAuthor, setBusyAuthor] = useState<string | null>(null);
  const [busyStory, setBusyStory] = useState<string | null>(null);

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

  const loadAll = useCallback(async () => {
    setError('');
    const [followingResult, sigoResult] = await Promise.all([listFollowing(), whatIFollow()]);

    if (followingResult.status === 'ok') {
      setFollowing(followingResult.data.items);
    } else {
      setError(followingResult.message);
    }

    if (sigoResult.status === 'ok') {
      setSigo(sigoResult.data);
    } else {
      setError(sigoResult.message);
      setSigo(null);
    }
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
      } catch (err) {
        console.error('Error verificando sesión', err);
      } finally {
        setLoading(false);
      }
    };

    void verify();
  }, [router]);

  useEffect(() => {
    if (!loading && !guest) void loadAll();
  }, [loading, guest, loadAll]);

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
        { label: t('nav.settings'), icon: 'settings', onClick: () => router.push('/cuenta/configuracion') },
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
        void loadAll();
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

  const toggleFollow = async (authorName: string) => {
    setBusyAuthor(authorName);
    const result = await unfollowCharacter(authorName);
    setBusyAuthor(null);

    if (result.status === 'ok') {
      setFollowing((prev) => prev.filter((item) => item.name !== authorName));
      return;
    }

    notify(result.message);
  };

  const removeFollowedStory = async (storyId: string) => {
    setBusyStory(storyId);
    const result = await unfollowStory(storyId);
    setBusyStory(null);

    if (result.status === 'ok') {
      setSigo((prev) =>
        prev ? { ...prev, stories: prev.stories.filter((story) => story.id !== storyId) } : prev,
      );
      return;
    }

    notify(result.message);
  };

  const name = character?.name ?? '';

  if (loading) {
    return (
      <PageSkeleton variant="list" />
    );
  }

  if (guest) {
    return (
      <GuestPreview
        activeRoute="following"
        title={t('guestPreview.following.title')}
        copy={t('guestPreview.following.copy')}
        muted={t('guestPreview.following.muted')}
        returnTo="/siguiendo"
      />
    );
  }

  return (
    <WyFrame
      characterInitials={initialsOf(character?.name)}
      avatarUrl={character?.avatarUrl}
      activeRoute="following"
      className="feed-home"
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
      <section className="screen following-page">
        <div className="screen-heading">
          <div>
            <h1>{t('common.following')}</h1>
            <p>
              {name
                ? t('following.subtitleNamed', { name })
                : t('following.subtitle')}
            </p>
          </div>
        </div>

        <div className="segmented following-tabs">
          <button
            type="button"
            className={tab === 'authors' ? 'active' : undefined}
            aria-current={tab === 'authors' ? 'page' : undefined}
            onClick={() => setTab('authors')}
          >
            {t('following.authors')}
          </button>
          <button
            type="button"
            className={tab === 'stories' ? 'active' : undefined}
            aria-current={tab === 'stories' ? 'page' : undefined}
            onClick={() => setTab('stories')}
          >
            {t('common.stories')}
          </button>
        </div>

        <p className="following-explainer">
          {tab === 'authors'
            ? t('following.explainAuthors')
            : t('following.explainStories')}
        </p>

        {error ? (
          <div className="auth-error" role="alert">
            {error}
            <button className="text-link" type="button" onClick={() => void loadAll()} style={{ marginLeft: 8 }}>
              {t('common.retry')}
            </button>
          </div>
        ) : null}

        {!error && tab === 'authors' ? (
          following.length > 0 ? (
            <div className="following-list">
              {following.map((person) => (
                <article key={person.name} className="card follow-row following-author">
                  <button
                    className="explore-person-avatar"
                    type="button"
                    onClick={() => router.push(`/personaje/${encodeURIComponent(person.name)}`)}
                    aria-label={t('explore.viewProfileAria', { name: person.name })}
                  >
                    <Avatar
                      initials={initialsOf(person.name)}
                      avatarUrl={person.avatarUrl}
                      size="sm"
                    />
                  </button>
                  <div>
                    <button
                      className="author-name"
                      type="button"
                      onClick={() => router.push(`/personaje/${encodeURIComponent(person.name)}`)}
                    >
                      {person.name}
                    </button>
                    {person.tagline ? <small>{person.tagline}</small> : null}
                  </div>
                  <button
                    className="secondary"
                    type="button"
                    disabled={busyAuthor === person.name}
                    onClick={() => void toggleFollow(person.name)}
                  >
                    {t('common.following')}
                  </button>
                </article>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <h2>{t('following.emptyAuthorsTitle')}</h2>
              <p>{t('following.emptyAuthorsCopy')}</p>
              <button className="secondary" type="button" onClick={() => router.push('/explorar')}>
                {t('feed.empty.cta')}
              </button>
            </div>
          )
        ) : null}

        {!error && tab === 'stories' ? (
          sigo && sigo.stories.length > 0 ? (
            <div className="story-list following-list">
              {sigo.stories.map((story) => (
                <article key={story.id} className="card following-story">
                  <div>
                    <h3>
                      <button
                        className="story-title-button"
                        type="button"
                        onClick={() => router.push(`/relato/${story.id}`)}
                      >
                        {story.title}
                      </button>
                    </h3>
                    <p>{story.author.name}</p>
                  </div>
                  <div className="story-row-actions">
                    <button className="secondary" type="button" onClick={() => router.push(`/relato/${story.id}`)}>
                      {t('myStories.readStory')}
                    </button>
                    <button
                      className="text-link danger"
                      type="button"
                      disabled={busyStory === story.id}
                      onClick={() => void removeFollowedStory(story.id)}
                    >
                      {t('following.unfollow')}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <h2>{t('following.emptyStoriesTitle')}</h2>
              <p>{t('following.emptyStoriesCopy')}</p>
              <button className="secondary" type="button" onClick={() => router.push('/feed')}>
                {t('following.goToFeed')}
              </button>
            </div>
          )
        ) : null}

      </section>
    </WyFrame>
  );
}
