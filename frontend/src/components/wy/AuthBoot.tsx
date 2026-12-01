'use client';

import { useI18n } from '@/components/providers/I18nProvider';

/**
 * Pantalla mínima mientras se comprueba la cookie de sesión. Evita mostrar el
 * formulario de acceso durante un instante a quien ya tiene sesión (por ejemplo
 * al abrir el acceso directo de la PWA).
 */
export default function AuthBoot() {
  const { t } = useI18n();
  return (
    <div className="wy auth-boot" role="status" aria-live="polite">
      <span className="auth-boot-spinner" aria-hidden />
      <span className="auth-boot-label">{t('auth.bootLoading')}</span>
    </div>
  );
}
