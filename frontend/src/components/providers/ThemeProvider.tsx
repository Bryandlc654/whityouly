'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type Theme = 'light' | 'dark' | 'system';

const STORAGE_KEY = 'withyouly-theme';
const COOKIE_KEY = 'withyouly-theme';
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

interface ThemeContextValue {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

/** Normaliza cualquier valor (cookie, API) a un tema válido. */
export function normalizeTheme(value: string | null | undefined): Theme {
  const base = value?.toLowerCase().trim();
  return base === 'light' || base === 'dark' || base === 'system' ? base : 'system';
}

/**
 * Aplica el tema claro/oscuro/sistema. En `system` no se fija `data-theme`:
 * el CSS decide con `prefers-color-scheme`.
 */
export function ThemeProvider({
  initialTheme = 'system',
  children,
}: {
  initialTheme?: Theme;
  children: ReactNode;
}) {
  const [theme, setThemeState] = useState<Theme>(normalizeTheme(initialTheme));

  useEffect(() => {
    const root = document.documentElement;

    if (theme === 'system') {
      delete root.dataset.theme;
    } else {
      root.dataset.theme = theme;
    }

    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      /* almacenamiento opcional (modo privado) */
    }

    const secure = window.location.protocol === 'https:' ? '; secure' : '';
    document.cookie = `${COOKIE_KEY}=${theme}; path=/; max-age=${COOKIE_MAX_AGE}; samesite=lax${secure}`;
  }, [theme]);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(normalizeTheme(next));
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const value = useMemo(
    () => ({ theme, setTheme, toggleTheme }),
    [theme, setTheme, toggleTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return context;
}
