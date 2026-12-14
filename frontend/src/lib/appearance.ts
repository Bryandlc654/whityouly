export type Theme = 'light' | 'dark' | 'system';

export const PALETTES = ['violet', 'ocean', 'forest', 'rose'] as const;
export type Palette = (typeof PALETTES)[number];

export const DEFAULT_PALETTE: Palette = 'violet';

export const PALETTE_OPTIONS: readonly {
  value: Palette;
  labelKey: string;
  swatchA: string;
  swatchB: string;
}[] = [
  { value: 'violet', labelKey: 'prefs.paletteViolet', swatchA: '#6246F5', swatchB: '#9B85FF' },
  { value: 'ocean', labelKey: 'prefs.paletteOcean', swatchA: '#006D8F', swatchB: '#5FC3DE' },
  { value: 'forest', labelKey: 'prefs.paletteForest', swatchA: '#246C52', swatchB: '#6ED8AE' },
  { value: 'rose', labelKey: 'prefs.paletteRose', swatchA: '#A42C65', swatchB: '#F18CBC' },
];

/** Normaliza cualquier valor (cookie, API) a un tema válido. */
export function normalizeTheme(value: string | null | undefined): Theme {
  const base = value?.toLowerCase().trim();
  return base === 'light' || base === 'dark' || base === 'system' ? base : 'system';
}

/** Normaliza cualquier valor (cookie, API) a una paleta válida. */
export function normalizePalette(value: string | null | undefined): Palette {
  const base = value?.toLowerCase().trim();
  return (PALETTES as readonly string[]).includes(base ?? '')
    ? (base as Palette)
    : DEFAULT_PALETTE;
}
