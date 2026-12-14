'use client';

import { useCallback, useEffect, useRef } from 'react';

/**
 * Hace crecer un textarea con su contenido hasta `maxLines` líneas visibles.
 * A partir de ahí queda el scroll interno. La altura se recalcula al cambiar
 * el valor, al redimensionar la ventana y al montar (incluido texto cargado
 * de forma asíncrona, como un borrador guardado).
 */
export function useAutoGrow(value: string, maxLines = 6) {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  const resize = useCallback(() => {
    const element = ref.current;
    if (!element) return;

    const styles = window.getComputedStyle(element);
    const lineHeight = Number.parseFloat(styles.lineHeight);
    const fontSize = Number.parseFloat(styles.fontSize);
    const unit =
      Number.isFinite(lineHeight) && lineHeight > 0
        ? lineHeight
        : Number.isFinite(fontSize) && fontSize > 0
          ? fontSize * 1.45
          : 23;
    const paddingY =
      (Number.parseFloat(styles.paddingTop) || 0) +
      (Number.parseFloat(styles.paddingBottom) || 0);
    const borderY =
      (Number.parseFloat(styles.borderTopWidth) || 0) +
      (Number.parseFloat(styles.borderBottomWidth) || 0);
    const borderBox = styles.boxSizing === 'border-box';

    const minOuter = Math.ceil(unit + paddingY + borderY);
    const maxOuter = Math.ceil(unit * maxLines + paddingY + borderY);
    const toCss = (outer: number) =>
      borderBox ? outer : Math.max(0, outer - paddingY - borderY);

    element.style.minHeight = `${toCss(minOuter)}px`;
    element.style.maxHeight = `${toCss(maxOuter)}px`;
    // Se vuelve a una línea para medir el alto real del contenido.
    element.style.height = `${toCss(minOuter)}px`;

    const contentOuter = element.scrollHeight + (borderBox ? borderY : 0);
    const nextOuter = Math.min(Math.max(contentOuter, minOuter), maxOuter);
    element.style.height = `${toCss(nextOuter)}px`;
    element.style.overflowY = contentOuter > maxOuter + 1 ? 'auto' : 'hidden';
  }, [maxLines]);

  useEffect(() => {
    resize();
  }, [resize, value]);

  useEffect(() => {
    const onResize = () => resize();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, [resize]);

  return { ref, resize };
}
