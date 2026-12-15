'use client';

import Icon from './Icon';
import { useI18n } from '@/components/providers/I18nProvider';
import { useTheme } from '@/components/providers/ThemeProvider';
import { savePreferences } from '@/lib/account';

/**
 * Cambia entre tema claro y oscuro. El texto y el icono indican el tema al que
 * se va a cambiar; el modo `system` se resuelve según el dispositivo.
 * En vistas autenticadas también guarda la preferencia en la cuenta.
 */
export default function ThemeToggle({ syncAccount = false }: { syncAccount?: boolean }) {
  const { t } = useI18n();
  const { resolvedTheme, toggleTheme } = useTheme();
  const nextTheme = resolvedTheme === 'dark' ? 'light' : 'dark';
  const actionLabel = t(nextTheme === 'light' ? 'theme.toggleToLight' : 'theme.toggleToDark');
  const visibleLabel = t(nextTheme === 'light' ? 'theme.lightMode' : 'theme.darkMode');

  const handleToggle = () => {
    const target = nextTheme;
    toggleTheme();
    if (!syncAccount) return;
    void savePreferences({ theme: target }).then((result) => {
      if (result.status === 'ok') {
        window.dispatchEvent(
          new CustomEvent('withyouly:theme-preference', { detail: target }),
        );
      }
    });
  };

  return (
    <button
      className="theme-toggle"
      type="button"
      onClick={handleToggle}
      aria-label={actionLabel}
      title={actionLabel}
      data-theme-next={nextTheme}
      data-theme-current={resolvedTheme}
    >
      <Icon name={nextTheme === 'light' ? 'sun' : 'moon'} />
      <span className="theme-toggle-label">{visibleLabel}</span>
    </button>
  );
}
