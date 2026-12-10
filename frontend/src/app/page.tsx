'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import AuthBoot from '@/components/wy/AuthBoot';
import { API_URL } from '@/lib/api';
import { authFetch, ensureAccessToken } from '@/lib/auth';

/**
 * Entrada de la app y `start_url` de la PWA. Recupera la cookie de refresco
 * antes de decidir: con sesión va al feed/onboarding; sin sesión, al feed como
 * invitado (el feed público no exige cuenta).
 */
export default function Home() {
  const router = useRouter();

  useEffect(() => {
    let active = true;

    void (async () => {
      const token = await ensureAccessToken();
      if (!active) return;
      if (!token) {
        router.replace('/feed');
        return;
      }

      let destination = '/feed';
      try {
        const character = await authFetch(`${API_URL}/characters/me`);
        if (character.status === 404) destination = '/onboarding';
        else if (character.status === 401) destination = '/login';
      } catch {
        /* el feed vuelve a comprobar la sesión */
      }

      if (active) router.replace(destination);
    })();

    return () => {
      active = false;
    };
  }, [router]);

  return <AuthBoot />;
}
