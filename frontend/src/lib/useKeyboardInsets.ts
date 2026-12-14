'use client';

import { useEffect } from 'react';

let subscribers = 0;
let teardown: (() => void) | null = null;

function start() {
  const root = document.documentElement;
  const viewport = window.visualViewport;

  const apply = () => {
    const layoutHeight = window.innerHeight;
    const visualHeight = viewport?.height ?? layoutHeight;
    const offsetTop = viewport?.offsetTop ?? 0;
    const keyboardInset = Math.max(0, layoutHeight - visualHeight - offsetTop);

    root.style.setProperty('--visual-height', `${visualHeight}px`);
    root.style.setProperty('--visual-top', `${offsetTop}px`);
    root.style.setProperty('--keyboard-inset', `${keyboardInset}px`);
  };

  apply();
  const raf = window.requestAnimationFrame(apply);
  window.addEventListener('resize', apply);
  window.addEventListener('orientationchange', apply);
  viewport?.addEventListener('resize', apply);
  viewport?.addEventListener('scroll', apply);

  teardown = () => {
    window.cancelAnimationFrame(raf);
    window.removeEventListener('resize', apply);
    window.removeEventListener('orientationchange', apply);
    viewport?.removeEventListener('resize', apply);
    viewport?.removeEventListener('scroll', apply);
    root.style.removeProperty('--visual-height');
    root.style.removeProperty('--visual-top');
    root.style.removeProperty('--keyboard-inset');
  };
}

/**
 * Publica en `:root` la altura visible real (`--visual-height`), el desplazamiento
 * superior (`--visual-top`) y el espacio que ocupa el teclado
 * (`--keyboard-inset`). Varios componentes pueden usarlo a la vez.
 */
export function useKeyboardInsets() {
  useEffect(() => {
    subscribers += 1;
    if (subscribers === 1) start();
    return () => {
      subscribers -= 1;
      if (subscribers === 0) {
        teardown?.();
        teardown = null;
      }
    };
  }, []);
}
