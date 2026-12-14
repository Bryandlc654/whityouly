'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Carga las miniaturas del catálogo con un límite de concurrencia y ritmo
 * acotado para no disparar el rate limit de nginx/API (429). Ante un 429
 * reintenta respetando `Retry-After`; si se agotan los intentos o el recurso
 * falla, muestra una alternativa textual sin romper el diseño.
 */
const MAX_CONCURRENT = 3;
const MIN_START_GAP_MS = 120;
const MAX_RETRIES = 2;

let active = 0;
let lastStart = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
const queue: Array<() => void> = [];

function pump() {
  if (timer) return;
  while (queue.length > 0 && active < MAX_CONCURRENT) {
    const wait = Math.max(0, lastStart + MIN_START_GAP_MS - Date.now());
    if (wait > 0) {
      timer = setTimeout(() => {
        timer = null;
        pump();
      }, wait);
      return;
    }
    const start = queue.shift();
    if (!start) return;
    active += 1;
    lastStart = Date.now();
    start();
  }
}

function acquire(): Promise<() => void> {
  return new Promise((resolve) => {
    const start = () => {
      let released = false;
      resolve(() => {
        if (released) return;
        released = true;
        active -= 1;
        pump();
      });
    };
    queue.push(start);
    pump();
  });
}

function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const timeout = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timeout);
        resolve();
      },
      { once: true },
    );
  });
}

async function download(src: string, signal: AbortSignal): Promise<string | null> {
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    let response: Response;
    try {
      response = await fetch(src, { signal, credentials: 'same-origin' });
    } catch {
      return null;
    }
    if (response.ok) {
      try {
        const blob = await response.blob();
        return blob.size > 0 ? URL.createObjectURL(blob) : null;
      } catch {
        return null;
      }
    }
    if (response.status === 429 && attempt < MAX_RETRIES) {
      const retryAfter = Number(response.headers.get('Retry-After'));
      const delayMs =
        Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(retryAfter * 1000, 5000)
          : 600 * (attempt + 1);
      await wait(delayMs, signal);
      if (signal.aborted) return null;
      continue;
    }
    return null;
  }
  return null;
}

interface CatalogAvatarImageProps {
  src: string;
  label: string;
  className?: string;
  width?: number;
  height?: number;
}

export default function CatalogAvatarImage({
  src,
  label,
  className,
  width = 96,
  height = 96,
}: CatalogAvatarImageProps) {
  const holderRef = useRef<HTMLSpanElement>(null);
  const [loaded, setLoaded] = useState<{ src: string; url: string } | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const objectUrl = loaded?.src === src ? loaded.url : null;
  const failed = failedSrc === src;
  const letter = Array.from(label.trim())[0]?.toUpperCase() ?? '?';

  useEffect(() => {
    const holder = holderRef.current;
    if (!holder) return;

    let cancelled = false;
    let createdUrl: string | null = null;
    let releaseSlot: (() => void) | null = null;
    const controller = new AbortController();
    let observer: IntersectionObserver | null = null;

    const load = async () => {
      const release = await acquire();
      releaseSlot = release;
      if (cancelled) {
        release();
        releaseSlot = null;
        return;
      }
      try {
        const result = await download(src, controller.signal);
        if (cancelled) {
          if (result) URL.revokeObjectURL(result);
          return;
        }
        if (!result) {
          setFailedSrc(src);
          return;
        }
        createdUrl = result;
        setLoaded({ src, url: result });
      } finally {
        releaseSlot?.();
        releaseSlot = null;
      }
    };

    if (typeof IntersectionObserver === 'undefined') {
      void load();
    } else {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            observer?.disconnect();
            observer = null;
            void load();
          }
        },
        { rootMargin: '120px' },
      );
      observer.observe(holder);
    }

    return () => {
      cancelled = true;
      controller.abort();
      observer?.disconnect();
      releaseSlot?.();
      releaseSlot = null;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [src]);

  if (objectUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={objectUrl}
        alt=""
        width={width}
        height={height}
        className={className}
        draggable={false}
        decoding="async"
        data-catalog-avatar="loaded"
      />
    );
  }

  return (
    <span
      ref={holderRef}
      className={className ? `avatar-fallback-letter ${className}` : 'avatar-fallback-letter'}
      aria-hidden="true"
      data-catalog-avatar={failed ? 'failed' : 'loading'}
    >
      {letter}
    </span>
  );
}
