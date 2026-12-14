export interface AdminRequestDeps {
  fetchWithAuth: (input: string, init?: RequestInit) => Promise<Response>;
  waitForStepUp: () => Promise<string | null>;
  readStoredStepUp: () => string | null;
  storeStepUp: (token: string) => void;
  onMfaEnrollRequired: () => void;
  timeoutMs: number;
}

export interface AttemptTimeout {
  init: RequestInit;
  cleanup: () => void;
}

/**
 * Crea una señal de timeout nueva para un único intento. Combina la señal
 * externa si existe y limpia el temporizador en `cleanup` para no dejar fugas.
 */
export function withAttemptTimeout(init: RequestInit, timeoutMs: number): AttemptTimeout {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    if (!controller.signal.aborted) {
      controller.abort(new DOMException('La petición tardó demasiado.', 'TimeoutError'));
    }
  }, timeoutMs);

  const external = init.signal;
  let onExternalAbort: (() => void) | null = null;
  if (external) {
    if (external.aborted) {
      controller.abort(external.reason);
    } else {
      onExternalAbort = () => {
        if (!controller.signal.aborted) controller.abort(external.reason);
      };
      external.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    init: { ...init, signal: controller.signal },
    cleanup: () => {
      clearTimeout(timer);
      if (onExternalAbort) external?.removeEventListener('abort', onExternalAbort);
    },
  };
}

async function errorCode(response: Response): Promise<string | null> {
  try {
    const body = (await response.clone().json()) as { code?: unknown };
    return typeof body?.code === 'string' ? body.code : null;
  } catch {
    return null;
  }
}

/**
 * Petición administrativa con step-up y timeout por intento. El primer intento
 * y el reintento llevan señales distintas: esperar el diálogo MFA nunca deja
 * abortado el segundo intento.
 */
export async function adminFetchWithDeps(
  input: string,
  init: RequestInit,
  deps: AdminRequestDeps,
): Promise<Response> {
  const withStepUp = (token: string | null): RequestInit => ({
    ...init,
    headers: {
      ...(init.headers ?? {}),
      ...(token ? { 'x-step-up': token } : {}),
    },
  });

  const first = withAttemptTimeout(withStepUp(deps.readStoredStepUp()), deps.timeoutMs);
  let response: Response;
  try {
    response = await deps.fetchWithAuth(input, first.init);
  } finally {
    first.cleanup();
  }

  if (response.status !== 403) return response;

  const code = await errorCode(response);
  if (code === 'MFA_ENROLL_REQUIRED') {
    deps.onMfaEnrollRequired();
    return response;
  }
  if (code !== 'STEP_UP_REQUIRED') return response;

  const token = await deps.waitForStepUp();
  if (!token) return response;

  deps.storeStepUp(token);
  const second = withAttemptTimeout(withStepUp(token), deps.timeoutMs);
  try {
    return await deps.fetchWithAuth(input, second.init);
  } finally {
    second.cleanup();
  }
}
