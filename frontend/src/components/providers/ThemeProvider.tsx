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

type ResolvedTheme = 'light' | 'dark';

interface ThemeContextValue {
  theme: Theme;
  /** Tema que se ve realmente (resuelve `system` con el sistema operativo). */
  resolvedTheme: ResolvedTheme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  palette: Palette;
  setPalette: (palette: Palette) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function systemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'light';
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function hasThemeCookie(): boolean {
  return document.cookie
    .split(';')
    .map((part) => part.trim())
    .some((part) => part.startsWith(`${COOKIE_KEY}=`));
}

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
  const initial = normalizeTheme(initialTheme);
  const [theme, setThemeState] = useState<Theme>(initial);
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(
    initial === 'system' ? 'light' : initial,
  );
  const [palette, setPaletteState] = useState<Palette>(normalizePalette(initialPalette));

  // Si la cookie desapareció pero queda preferencia en localStorage, se recupera.
  // Se ejecuta antes del efecto de persistencia para no sobrescribirla con `system`.
  useEffect(() => {
    if (hasThemeCookie()) return;
    try {
      const stored = normalizeTheme(window.localStorage.getItem(STORAGE_KEY));
      // Sincronización intencional con una fuente externa (localStorage) al montar.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (stored !== initial) setThemeState(stored);
    } catch {
      /* almacenamiento opcional (modo privado) */
    }
    // Solo al montar: la cookie y localStorage se mantienen sincronizados después.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  // Mantiene el icono y la etiqueta del botón sincronizados con el tema efectivo,
  // también cuando la preferencia es `system` y cambia el ajuste del dispositivo.
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => {
      setResolvedTheme(theme === 'system' ? (media.matches ? 'dark' : 'light') : theme);
    };
    sync();
    if (theme !== 'system' || typeof media.addEventListener !== 'function') return;
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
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
    setThemeState((prev) => {
      const effective: ResolvedTheme =
        prev === 'system' ? systemTheme() : prev;
      return effective === 'dark' ? 'light' : 'dark';
    });
  }, []);

  const setPalette = useCallback((next: Palette) => {
    setPaletteState(normalizePalette(next));
  }, []);

  const value = useMemo(
    () => ({ theme, resolvedTheme, setTheme, toggleTheme, palette, setPalette }),
    [theme, resolvedTheme, setTheme, toggleTheme, palette, setPalette],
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
