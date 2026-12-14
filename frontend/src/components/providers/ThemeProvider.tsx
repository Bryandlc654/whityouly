'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  DEFAULT_PALETTE,
  normalizePalette,
  normalizeTheme,
  type Palette,
  type Theme,
} from '@/lib/appearance';

export { normalizePalette, normalizeTheme };
export type { Palette, Theme };

const STORAGE_KEY = 'withyouly-theme';
const COOKIE_KEY = 'withyouly-theme';
const PALETTE_STORAGE_KEY = 'withyouly-palette';
const PALETTE_COOKIE_KEY = 'withyouly-palette';
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

interface ThemeContextValue {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  palette: Palette;
  setPalette: (palette: Palette) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

/**
 * Aplica el tema claro/oscuro/sistema y la paleta de acento. En `system` no se
 * fija `data-theme`: el CSS decide con `prefers-color-scheme`. La paleta se fija
 * siempre en `data-palette` para que el CSS de `palettes.css` la use.
 */
export function ThemeProvider({
  initialTheme = 'system',
  initialPalette = DEFAULT_PALETTE,
  children,
}: {
  initialTheme?: Theme;
  initialPalette?: Palette;
  children: ReactNode;
}) {
  const [theme, setThemeState] = useState<Theme>(normalizeTheme(initialTheme));
  const [palette, setPaletteState] = useState<Palette>(normalizePalette(initialPalette));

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

  useEffect(() => {
    document.documentElement.dataset.palette = palette;
    try {
      window.localStorage.setItem(PALETTE_STORAGE_KEY, palette);
    } catch {
      /* almacenamiento opcional (modo privado) */
    }

    const secure = window.location.protocol === 'https:' ? '; secure' : '';
    document.cookie = `${PALETTE_COOKIE_KEY}=${palette}; path=/; max-age=${COOKIE_MAX_AGE}; samesite=lax${secure}`;
  }, [palette]);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(normalizeTheme(next));
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const setPalette = useCallback((next: Palette) => {
    setPaletteState(normalizePalette(next));
  }, []);

  const value = useMemo(
    () => ({ theme, setTheme, toggleTheme, palette, setPalette }),
    [theme, setTheme, toggleTheme, palette, setPalette],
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
