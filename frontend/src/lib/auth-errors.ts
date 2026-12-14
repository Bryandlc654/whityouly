/**
 * Clasificación de respuestas 401 del API.
 *
 * Solo los 401 del guard/refresh con código `SESSION_EXPIRED` representan una
 * sesión vencida o revocada que debe intentar renovarse. Cualquier otro 401
 * (contraseña actual incorrecta, código MFA erróneo, etc.) es un error de
 * negocio: se devuelve a la pantalla sin cerrar la sesión.
 */
export const AUTH_SESSION_EXPIRED_CODE = 'SESSION_EXPIRED';

export function isSessionExpiredPayload(payload: unknown): boolean {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;
  return (payload as Record<string, unknown>).code === AUTH_SESSION_EXPIRED_CODE;
}

export async function isSessionExpiredResponse(response: Response): Promise<boolean> {
  if (response.status !== 401) return false;
  try {
    // clone(): el llamante debe poder leer el cuerpo original de un 401 de negocio.
    const payload = (await response.clone().json()) as unknown;
    return isSessionExpiredPayload(payload);
  } catch {
    // Cuerpo vacío o no JSON: se trata como error de negocio (no cerrar sesión).
    return false;
  }
}
