'use client';

import Icon from './Icon';
import { useI18n } from '@/components/providers/I18nProvider';
import { useTheme } from '@/components/providers/ThemeProvider';

/**
 * Cambia entre tema claro y oscuro. El texto y el icono indican el tema al que
 * se va a cambiar; el modo `system` se resuelve según el dispositivo.
 */
export default function ThemeToggle() {
  const { t } = useI18n();
  const { resolvedTheme, toggleTheme } = useTheme();
  const nextTheme = resolvedTheme === 'dark' ? 'light' : 'dark';
  const actionLabel = t(nextTheme === 'light' ? 'theme.toggleToLight' : 'theme.toggleToDark');
  const visibleLabel = t(nextTheme === 'light' ? 'theme.lightMode' : 'theme.darkMode');

  return (
    <button
      className="theme-toggle"
      type="button"
      onClick={toggleTheme}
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
