import { API_URL } from './api';
import { isSessionExpiredResponse } from './auth-errors';
import { LOGOUT_FAILED_EVENT, performLogout } from './logout-flow';

/** Evento global para que la app cierre la sesión de forma coordinada. */
export const SESSION_EXPIRED_EVENT = 'withyouly:session-expired';

/** Caché de rol por pestaña: evita repetir /users/me solo para pintar el acceso. */
export const ROLE_CACHE_KEY = 'withyouly-role';
export const SESSION_CHANGED_EVENT = 'withyouly:session-changed';

/**
 * El access token vive solo en memoria. No se persiste en localStorage: un XSS
 * no puede leerlo de forma persistente y, al recargar, se recupera con la
 * cookie httpOnly de refresco. El refresh token sigue siendo inaccesible a JS.
 */
let accessToken: string | null = null;

export const tokenStorage = {
  getAccess(): string | null {
    return accessToken;
  },
  setAccess(next: string): void {
    accessToken = next;
    bootstrapPromise = null;
  },
  clear(): void {
    accessToken = null;
    bootstrapPromise = null;
    try {
      sessionStorage.removeItem(ROLE_CACHE_KEY);
    } catch {
      /* almacenamiento bloqueado */
    }
  },
};

let refreshInFlight: Promise<boolean> | null = null;
/**
 * Recuperación inicial de la sesión. Se comparte entre peticiones y páginas para
 * que una carga privada no envíe peticiones sin token (y provoque 401 en
 * cascada) antes de que termine el primer refresco.
 */
let bootstrapPromise: Promise<boolean> | null = null;

async function refreshAccessToken(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const res = await fetch(`${API_URL}/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
        });

        if (!res.ok) return false;

        const data = await res.json();
        tokenStorage.setAccess(data.accessToken);
        return true;
      } catch {
        return false;
      } finally {
        refreshInFlight = null;
      }
    })();
  }

  return refreshInFlight;
}

/**
 * Garantiza que hay un access token en memoria, recuperándolo con la cookie de
 * refresco si la pestaña se acaba de cargar. Devuelve null para invitados.
 */
export async function ensureAccessToken(): Promise<string | null> {
  if (tokenStorage.getAccess()) {
    return tokenStorage.getAccess();
  }
  const refreshed = await bootstrapSession();
  return refreshed ? tokenStorage.getAccess() : null;
}

async function bootstrapSession(): Promise<boolean> {
  if (tokenStorage.getAccess()) return true;
  if (!bootstrapPromise) {
    bootstrapPromise = refreshAccessToken().then((ok) => {
      // Un fallo no se memoriza: si la sesión se abre en otra pestaña, la
      // siguiente petición puede recuperarla.
      if (!ok) bootstrapPromise = null;
      return ok;
    });
  }
  return bootstrapPromise;
}

/**
 * fetch autenticado: adjunta el access token y, ante un 401, intenta
 * renovarlo con la cookie de refresco (rotación) y reintenta una vez.
 */
export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const buildInit = (token: string | null): RequestInit => ({
    ...init,
    credentials: 'include',
    headers: {
      ...(init.headers ?? {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });

  // Recupera la sesión antes de la primera petición: evita enviar peticiones
  // sin token al cargar una página privada y el 401 en cascada que generaban.
  await bootstrapSession();

  // Solo hay "sesión expirada" si existía una sesión que no se pudo renovar.
  // Un invitado que recibe un 401 no debe ver el aviso modal.
  const hadSession = Boolean(tokenStorage.getAccess());

  const response = await fetch(input, buildInit(tokenStorage.getAccess()));

  if (response.status !== 401) {
    return response;
  }

  // Sin sesión previa no hay nada que renovar (invitado o sesión ya cerrada):
  // se devuelve el 401 para que la página decida, sin disparar el modal.
  if (!hadSession) {
    return response;
  }

  // Solo un 401 de sesión (con código SESSION_EXPIRED) renueva el token y
  // reintenta. Un 401 de negocio —contraseña actual incorrecta, código MFA
  // erróneo, etc.— vuelve intacto a la pantalla y conserva la sesión.
  if (!(await isSessionExpiredResponse(response))) {
    return response;
  }

  const refreshed = await refreshAccessToken();
  if (!refreshed) {
    tokenStorage.clear();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    }
    return response;
  }

  return fetch(input, buildInit(tokenStorage.getAccess()));
}

const LOGOUT_ATTEMPT_TIMEOUT_MS = 3_000;
let logoutInFlight: Promise<boolean> | null = null;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * Cierra la sesión. Devuelve `true` solo si el servidor confirmó la revocación;
 * si no hubo acuse conserva la sesión local, emite `withyouly:logout-failed` y
 * devuelve `false` para que la UI no navegue como si hubiera cerrado.
 */
export function logout(allSessions = false): Promise<boolean> {
  if (logoutInFlight) return logoutInFlight;

  const run = performLogout(allSessions, {
    request: async (all) => {
      if (all) {
        return authFetch(`${API_URL}/auth/logout-all`, {
          method: 'POST',
          keepalive: true,
          signal: AbortSignal.timeout(LOGOUT_ATTEMPT_TIMEOUT_MS),
        });
      }
      return fetch(`${API_URL}/auth/logout`, {
        method: 'POST',
        credentials: 'include',
        keepalive: true,
        signal: AbortSignal.timeout(LOGOUT_ATTEMPT_TIMEOUT_MS),
      });
    },
    clearSession: () => tokenStorage.clear(),
    emitFailed: (all) => {
      window.dispatchEvent(
        new CustomEvent(LOGOUT_FAILED_EVENT, { detail: { allSessions: all } }),
      );
    },
    sleep,
  }).finally(() => {
    logoutInFlight = null;
  });

  logoutInFlight = run;
  return run;
}
