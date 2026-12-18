'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { API_URL } from '@/lib/api';
import { fetchAccount, type Account } from '@/lib/account';
import { ensureAccessToken, authFetch, logout as endSession, tokenStorage } from '@/lib/auth';
import type { CharacterSummary } from '@/components/feed/types';
import Avatar from '@/components/wy/Avatar';
import Icon from '@/components/wy/Icon';
import RightRail from '@/components/wy/RightRail';
import GuestPreview from '@/components/wy/GuestPreview';
import WyFrame, { type WyRoute } from '@/components/wy/Shell';
import { Sheet, type SheetRow } from '@/components/wy/Overlays';
import { fetchPublicProfile } from '@/lib/characters';
import { listFollowersOf, listFollowingOf } from '@/lib/follows';
import { listMyStories } from '@/lib/stories';
import { getTree, type TreeView } from '@/lib/tree';
import { useI18n } from '@/components/providers/I18nProvider';
import PageSkeleton from '@/components/wy/PageSkeleton';

interface ProfileStats {
  stories: number;
  companionships: number;
  followers: number;
  following: number;
}

const EMPTY_STATS: ProfileStats = {
  stories: 0,
  companionships: 0,
  followers: 0,
  following: 0,
};

function initialsOf(name?: string | null) {
  if (!name) return '?';
  return name.trim().slice(0, 2).toUpperCase();
}

export default function ProfilePage() {
  const router = useRouter();
  const { t } = useI18n();
  const [account, setAccount] = useState<Account | null>(null);
  const [character, setCharacter] = useState<CharacterSummary | null>(null);
  const [stats, setStats] = useState<ProfileStats>(EMPTY_STATS);
  const [tree, setTree] = useState<TreeView | null>(null);

  useEffect(() => {
    getTree()
      .then(setTree)
      .catch(() => setTree(null));
  }, []);

  const completedTrees = tree?.cycle.completed ?? 0;
  const cycleDrops = tree?.cycle.drops ?? 0;
  const treeCopy = t(
    completedTrees === 1 ? 'account.treeProgress.one' : 'account.treeProgress.many',
    {
      trees: completedTrees,
      drops: Math.max(0, cycleDrops),
      goal: tree?.cycle.goal ?? 300,
    },
  );
  const [loading, setLoading] = useState(true);
  const [guest, setGuest] = useState(false);
  const [error, setError] = useState('');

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

  useEffect(() => {
    const load = async () => {
      if (!(await ensureAccessToken())) {
        setGuest(true);
        setLoading(false);
        return;
      }

      try {
        const accountResult = await fetchAccount();
        if (accountResult.status === 'ok') setAccount(accountResult.data);
      } catch {
        /* el perfil puede cargarse sin los datos de la cuenta */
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
        if (!res.ok) {
          setError('account.loadError');
          setLoading(false);
          return;
        }

        const loadedCharacter: CharacterSummary = await res.json();
        setCharacter(loadedCharacter);

        const name = loadedCharacter.name;
        const [publicProfile, followersResult, followingResult, storiesResult] = await Promise.all([
          fetchPublicProfile(name),
          listFollowersOf(name, { limit: 1 }),
          listFollowingOf(name, { limit: 1 }),
          listMyStories({ status: 'PUBLISHED' }),
        ]);

        const publishedStories = storiesResult.status === 'ok' ? storiesResult.data.items : [];
        const fallback: ProfileStats = {
          stories: publishedStories.length,
          companionships: publishedStories.reduce((total, story) => total + story.supportCount, 0),
          followers: followersResult.status === 'ok' ? followersResult.data.total : 0,
          following: followingResult.status === 'ok' ? followingResult.data.total : 0,
        };

        if (publicProfile.status === 'found' && publicProfile.profile.stats) {
          const publicStats = publicProfile.profile.stats;
          setStats({
            stories: publicStats.stories,
            companionships: publicStats.companionshipsReceived,
            followers: publicStats.followers,
            following: publicStats.following,
          });
        } else {
          setStats(fallback);
        }
      } catch (err) {
        console.error('Error cargando el perfil', err);
        setError('account.loadError');
      } finally {
        setLoading(false);
      }
    };

    void load();
  }, [router]);

  const logout = useCallback(async () => {
    if (await endSession()) {
      router.push('/login');

    }
  }, [router]);

  const openAccount = () => {
    setSheet({
      title: t('nav.account'),
      rows: [
        ...(account?.role === 'SUPERADMIN'
          ? [
              {
                label: t('account.superadminPanel'),
                icon: 'shield' as const,
                onClick: () => router.push('/admin'),
              },
            ]
          : []),
        { label: t('accountMenu.editProfile'), icon: 'edit', onClick: () => router.push('/perfil/editar') },
        { label: t('nav.myStories'), icon: 'book', onClick: () => router.push('/mis-relatos') },
        { label: t('accountMenu.myReports'), icon: 'flag', onClick: () => router.push('/mis-reportes') },
        { label: t('accountMenu.helpSupport'), icon: 'mail', onClick: () => router.push('/soporte') },
        {
          label: t('settings.title'),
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
      case 'mood':
        router.push('/mi-diario');
        break;
      case 'pulso':
        router.push('/pulso');
        break;
      case 'tree':
        router.push('/mi-arbol');
        break;
      case 'my-stories':
        router.push('/mis-relatos');
        break;
      case 'following':
        router.push('/siguiendo');
        break;
      case 'explore':
        router.push('/explorar');
        break;
      case 'profile':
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

  const name = character?.name ?? '';
  const isStaff =
    account?.role === 'MODERATOR' || account?.role === 'ADMIN' || account?.role === 'SUPERADMIN';
  const isSuperadmin = account?.role === 'SUPERADMIN';

  if (loading) {
    return (
      <PageSkeleton variant="detail" />
    );
  }

  if (guest) {
    return (
      <GuestPreview
        activeRoute="profile"
        title={t('guestPreview.profile.title')}
        copy={t('guestPreview.profile.copy')}
        muted={t('guestPreview.profile.muted')}
        returnTo="/cuenta"
      />
    );
  }

  return (
    <WyFrame
      characterInitials={initialsOf(character?.name)}
      avatarUrl={character?.avatarUrl}
      activeRoute="profile"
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
      <section className="screen profile-page-v42">
        <section className="profile-card card">
          <div className="profile-top">
            <Avatar
              initials={initialsOf(character?.name)}
              avatarUrl={character?.avatarUrl}
              size="lg"
              alt={t('account.avatarAlt')}
            />
            <div className="profile-copy">
              <h1>{name || t('account.yourAlias')}</h1>
              <p>@{name ? name.toLowerCase() : 'withyouly'}</p>
            </div>
            <div className="profile-actions">
              <button className="secondary" type="button" onClick={() => router.push('/perfil/editar')}>
                {t('accountMenu.editProfile')}
              </button>
              <button
                className="text-link"
                type="button"
                onClick={() => router.push(`/personaje/${encodeURIComponent(name)}`)}
              >
                {t('account.viewPublicProfile')}
              </button>
            </div>
          </div>

          {character?.bio ? <p className="profile-bio">{character.bio}</p> : null}

          <div className="profile-stats">
            <div>
              <b>{stats.stories}</b>
              <small>{t('common.stories')}</small>
            </div>
            <div>
              <b>{stats.companionships}</b>
              <small>{t('account.stats.companionships')}</small>
            </div>
            <button
              className="profile-stat"
              type="button"
              onClick={() => router.push(`/seguidores/${encodeURIComponent(name)}`)}
            >
              <b>{stats.followers}</b>
              <small>{t('common.followers')}</small>
            </button>
            <button
              className="profile-stat"
              type="button"
              onClick={() => router.push(`/seguidores/${encodeURIComponent(name)}?tab=following`)}
            >
              <b>{stats.following}</b>
              <small>{t('common.following')}</small>
            </button>
          </div>

          <button
            className="text-link follower-entry"
            type="button"
            onClick={() => router.push(`/seguidores/${encodeURIComponent(name)}`)}
          >
            {t('account.viewFollowers')}
          </button>
        </section>

        <section className="settings-list card">
          <button className="settings-row" type="button" onClick={() => router.push('/mis-relatos')}>
            <Icon name="book" />
            <span>
              <b>{t('nav.myStories')}</b>
              <small>{t('account.rows.myStoriesCopy')}</small>
            </span>
            <Icon name="chevron" />
          </button>
          <button className="settings-row" type="button" onClick={() => router.push('/mi-diario')}>
            <Icon name="pulse" />
            <span>
              <b>{t('spaceNav.diary')}</b>
              <small>{t('account.rows.diaryCopy')}</small>
            </span>
            <Icon name="chevron" />
          </button>
          <button className="settings-row" type="button" onClick={() => router.push('/mi-arbol')}>
            <Icon name="bonsai" />
            <span>
              <b>{t('spaceNav.tree')}</b>
              <small>{treeCopy}</small>
            </span>
            <Icon name="chevron" />
          </button>
          <button className="settings-row" type="button" onClick={() => router.push('/mis-capsulas')}>
            <Icon name="clock" />
            <span>
              <b>{t('account.rows.capsules')}</b>
              <small>{t('account.rows.capsulesCopy')}</small>
            </span>
            <Icon name="chevron" />
          </button>
          <button className="settings-row" type="button" onClick={() => router.push('/cuenta/configuracion')}>
            <Icon name="settings" />
            <span>
              <b>{t('settings.title')}</b>
              <small>{t('account.rows.settingsCopy')}</small>
            </span>
            <Icon name="chevron" />
          </button>
          <button className="settings-row" type="button" onClick={() => router.push('/ayuda')}>
            <Icon name="shield" />
            <span>
              <b>{t('settings.help')}</b>
              <small>{t('account.rows.helpCopy')}</small>
            </span>
            <Icon name="chevron" />
          </button>
          {isSuperadmin ? (
            <button className="settings-row" type="button" onClick={() => router.push('/admin')}>
              <Icon name="shield" />
              <span>
                <b>{t('account.superadminPanel')}</b>
                <small>{t('account.rows.adminCopy')}</small>
              </span>
              <Icon name="chevron" />
            </button>
          ) : null}
          {isStaff ? (
            <button className="settings-row" type="button" onClick={() => router.push('/moderacion')}>
              <Icon name="flag" />
              <span>
                <b>{t('account.moderationPanel')}</b>
                <small>{t('account.rows.moderationCopy')}</small>
              </span>
              <Icon name="chevron" />
            </button>
          ) : null}
        </section>

        {error ? (
          <div className="auth-error" role="alert">
            {t(error)}
          </div>
        ) : null}
      </section>
    </WyFrame>
  );
}
