export const LOGOUT_FAILED_EVENT = 'withyouly:logout-failed';

export interface LogoutDeps {
  request: (allSessions: boolean) => Promise<Response>;
  clearSession: () => void;
  emitFailed: (allSessions: boolean) => void;
  sleep: (ms: number) => Promise<void>;
  backoffMs?: readonly number[];
}

const DEFAULT_BACKOFF_MS = [500, 1500] as const;

function isHealthyAck(response: Response): boolean {
  return response.ok || response.status === 401 || response.status === 403;
}

/**
 * Cierra la sesión solo con acuse del servidor. Si la red falla se reintenta
 * con backoff y, si no hay confirmación, NO se limpia el token local: la sesión
 * sigue siendo válida y la UI debe avisarlo.
 */
export async function performLogout(
  allSessions: boolean,
  deps: LogoutDeps,
): Promise<boolean> {
  const backoff = deps.backoffMs ?? DEFAULT_BACKOFF_MS;

  for (let attempt = 0; attempt <= backoff.length; attempt += 1) {
    try {
      const response = await deps.request(allSessions);
      if (isHealthyAck(response)) {
        deps.clearSession();
        return true;
      }
    } catch {
      /* error de red o timeout: se reintenta */
    }

    const delay = backoff[attempt];
    if (delay !== undefined) await deps.sleep(delay);
  }

  deps.emitFailed(allSessions);
  return false;
}
