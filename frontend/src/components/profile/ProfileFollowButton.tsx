'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { API_URL } from '@/lib/api';
import { authFetch, ensureAccessToken } from '@/lib/auth';
import { followCharacter, unfollowCharacter, whatIFollow } from '@/lib/follows';
import { useI18n } from '@/components/providers/I18nProvider';

export default function ProfileFollowButton({ name }: { name: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [visible, setVisible] = useState(false);
  const [following, setFollowing] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      const token = await ensureAccessToken();
      if (!token || !active) return;

      const [me, follows] = await Promise.all([
        authFetch(`${API_URL}/characters/me`).catch(() => null),
        whatIFollow(),
      ]);
      if (!active) return;

      if (me?.ok) {
        const character = (await me.json().catch(() => null)) as { name?: string } | null;
        if (character?.name === name) return;
      }

      if (follows.status === 'ok') {
        setFollowing(follows.data.characters.some((item) => item.name === name));
      }
      setVisible(true);
    })();
    return () => {
      active = false;
    };
  }, [name]);

  if (!visible) return null;

  const toggle = async () => {
    if (busy) return;
    const token = await ensureAccessToken();
    if (!token) {
      router.push('/login');
      return;
    }

    setBusy(true);
    const result = following ? await unfollowCharacter(name) : await followCharacter(name);
    setBusy(false);
    if (result.status === 'ok') {
      setFollowing(result.data.following);
    }
  };

  return (
    <button
      className={following ? 'secondary' : 'primary'}
      type="button"
      onClick={() => void toggle()}
      disabled={busy}
      aria-pressed={following}
    >
      {following ? t('common.following') : t('publicProfile.follow')}
    </button>
  );
}
