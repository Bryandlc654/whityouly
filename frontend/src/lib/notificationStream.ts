'use client';

import { API_URL } from './api';
import { authFetch } from './auth';

/**
 * Un único flujo SSE por pestaña para todas las vistas que necesitan avisos.
 * `authFetch` renueva el access token si la conexión recibe un 401.
 */
type Listener = () => void;

const listeners = new Set<Listener>();
let controller: AbortController | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let retry = 0;
let connecting = false;

function notifyListeners() {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      /* un listener roto no debe cortar el flujo */
    }
  }
}

function scheduleReconnect() {
  if (retryTimer || listeners.size === 0) return;
  const delay = Math.min(30_000, 1_000 * 2 ** Math.min(retry, 5));
  retry += 1;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void connect();
  }, delay);
}

async function connect() {
  if (connecting || listeners.size === 0) return;
  connecting = true;
  controller = new AbortController();

  try {
    const response = await authFetch(`${API_URL}/notifications/stream`, {
      headers: { Accept: 'text/event-stream' },
      signal: controller.signal,
    });

    if (!response.ok || !response.body) {
      throw new Error(`SSE ${response.status}`);
    }

    retry = 0;
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (listeners.size > 0) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split('\n\n');
      buffer = blocks.pop() ?? '';

      for (const block of blocks) {
        if (!block.includes('data:')) continue;
        if (block.includes('"type":"ping"')) continue;
        notifyListeners();
      }
    }
  } catch {
    /* sin conexión o servidor caído: se reintenta con backoff */
  } finally {
    connecting = false;
    if (listeners.size > 0) scheduleReconnect();
  }
}

export function subscribeToNotifications(listener: Listener): () => void {
  listeners.add(listener);
  if (!connecting && !retryTimer) void connect();

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      controller?.abort();
      controller = null;
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = null;
      retry = 0;
    }
  };
}
