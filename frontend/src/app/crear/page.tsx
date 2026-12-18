'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { API_URL } from '@/lib/api';
import { authFetch, ensureAccessToken } from '@/lib/auth';
import CreateStoryV58 from '@/components/wy/CreateStoryV58';
import ProfileShell from '@/components/wy/ProfileShell';
import GuestPreview from '@/components/wy/GuestPreview';
import { useI18n } from '@/components/providers/I18nProvider';

export default function CreateStoryPage() {
  const router = useRouter();
  const { t } = useI18n();
  const [guest, setGuest] = useState(false);
  const [character, setCharacter] = useState<{ name: string; avatarUrl: string | null }>({
    name: '',
    avatarUrl: null,
  });

  useEffect(() => {
    void (async () => {
      if (!(await ensureAccessToken())) {
        setGuest(true);
        return;
      }

      try {
        const res = await authFetch(`${API_URL}/characters/me`);
        if (res.status === 401) {
          setGuest(true);
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as { name?: string; avatarUrl?: string | null };
          setCharacter({ name: data.name ?? '', avatarUrl: data.avatarUrl ?? null });
        }
      } catch {
        /* el compositor funciona sin el nombre */
      }
    })();
  }, [router]);

  if (guest) {
    return (
      <GuestPreview
        activeRoute="my-stories"
        title={t('guestPreview.create.title')}
        copy={t('guestPreview.create.copy')}
        muted={t('guestPreview.create.muted')}
        returnTo="/crear"
      />
    );
  }

  return (
    <ProfileShell className="compose-mode">
      <CreateStoryV58
        characterName={character.name}
        avatarUrl={character.avatarUrl}
        onCreated={(story, published) => {
          router.push(
            published ? `/feed?publicado=${encodeURIComponent(story.id)}` : '/mis-relatos',
          );
          router.refresh();
        }}
      />
    </ProfileShell>
  );
}
