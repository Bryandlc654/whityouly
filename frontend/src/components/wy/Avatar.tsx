'use client';

import Image from 'next/image';
import { useState } from 'react';

interface AvatarProps {
  initials: string;
  avatarUrl?: string | null;
  size?: 'sm' | 'md' | 'lg';
  alt?: string;
}

const AVATAR_PIXELS = { sm: 42, md: 50, lg: 76 } as const;

export default function Avatar({ initials, avatarUrl, size = 'md', alt }: AvatarProps) {
  const cls = size === 'sm' ? 'avatar-sm' : size === 'lg' ? 'avatar-lg' : 'avatar-md';
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = Boolean(avatarUrl) && failedUrl !== avatarUrl;

  return (
    <span
      className={showImage ? `avatar avatar-art avatar-illustrated ${cls}` : `avatar ${cls}`}
      data-avatar-state={showImage ? 'image' : 'fallback'}
    >
      {showImage && avatarUrl ? (
        <Image
          src={avatarUrl}
          alt={alt ?? ''}
          width={AVATAR_PIXELS[size]}
          height={AVATAR_PIXELS[size]}
          sizes={`${AVATAR_PIXELS[size]}px`}
          loading="lazy"
          decoding="async"
          draggable={false}
          // Si la imagen falla (404, 429 o red), se muestran las iniciales en
          // el mismo contenedor y se reintenta si cambia la URL.
          onError={() => setFailedUrl(avatarUrl)}
          // El host cambia entre desarrollo y producción y el backend ya
          // entrega un WebP recortado, así que no pasa por el optimizador.
          unoptimized
        />
      ) : (
        initials
      )}
    </span>
  );
}
