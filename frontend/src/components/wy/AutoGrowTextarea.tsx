'use client';

import {
  forwardRef,
  useCallback,
  useEffect,
  useState,
  type FocusEvent,
  type TextareaHTMLAttributes,
} from 'react';
import { useAutoGrow } from '@/lib/useAutoGrow';

type Props = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  maxLines?: number;
};

/**
 * Textarea de comentarios que crece hasta `maxLines` (6 por defecto), mantiene
 * scroll interno después y garantiza que el campo y su botón queden dentro del
 * área visible cuando aparece el teclado virtual.
 */
const AutoGrowTextarea = forwardRef<HTMLTextAreaElement, Props>(function AutoGrowTextarea(
  { maxLines = 6, value, rows = 1, onFocus, onBlur, style, ...rest },
  forwardedRef,
) {
  const { ref: innerRef, resize } = useAutoGrow(typeof value === 'string' ? value : '', maxLines);
  const [focused, setFocused] = useState(false);

  const setRef = useCallback(
    (node: HTMLTextAreaElement | null) => {
      innerRef.current = node;
      if (typeof forwardedRef === 'function') forwardedRef(node);
      else if (forwardedRef) forwardedRef.current = node;
    },
    [forwardedRef, innerRef],
  );

  const ensureVisible = useCallback(() => {
    const element = innerRef.current;
    if (!element || document.activeElement !== element) return;

    const viewport = window.visualViewport;
    const visualTop = viewport?.offsetTop ?? 0;
    const visualBottom = visualTop + (viewport?.height ?? window.innerHeight);
    const container =
      (element.closest(
        '.conversation-compose, .comment-composer, .comment-edit, .reply-composer',
      ) as HTMLElement | null) ?? element;
    const rect = container.getBoundingClientRect();
    if (rect.bottom > visualBottom - 8 || rect.top < visualTop + 8) {
      container.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [innerRef]);

  useEffect(() => {
    if (!focused) return;
    const first = window.setTimeout(ensureVisible, 120);
    const second = window.setTimeout(ensureVisible, 350);
    const viewport = window.visualViewport;
    window.addEventListener('resize', ensureVisible);
    viewport?.addEventListener('resize', ensureVisible);
    viewport?.addEventListener('scroll', ensureVisible);
    return () => {
      window.clearTimeout(first);
      window.clearTimeout(second);
      window.removeEventListener('resize', ensureVisible);
      viewport?.removeEventListener('resize', ensureVisible);
      viewport?.removeEventListener('scroll', ensureVisible);
    };
  }, [ensureVisible, focused]);

  useEffect(() => {
    if (!focused) return;
    const raf = window.requestAnimationFrame(() => {
      resize();
      ensureVisible();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [ensureVisible, focused, resize, value]);

  const handleFocus = (event: FocusEvent<HTMLTextAreaElement>) => {
    onFocus?.(event);
    setFocused(true);
  };

  const handleBlur = (event: FocusEvent<HTMLTextAreaElement>) => {
    onBlur?.(event);
    setFocused(false);
  };

  return (
    <textarea
      {...rest}
      ref={setRef}
      rows={rows}
      value={value}
      onFocus={handleFocus}
      onBlur={handleBlur}
      style={{ ...style }}
    />
  );
});

export default AutoGrowTextarea;
