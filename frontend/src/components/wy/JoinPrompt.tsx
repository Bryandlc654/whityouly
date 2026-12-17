'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Icon from './Icon';
import { useI18n } from '@/components/providers/I18nProvider';
import { rememberReturnTo } from '@/lib/returnTo';

/**
 * Invitación a unirse para quien lee un relato compartido sin cuenta. Leer es
 * público; acompañar, comentar o seguir requiere iniciar sesión o registrarse.
 * Tras entrar, la persona vuelve a `returnTo` (el relato que estaba leyendo).
 */

interface Props {
  returnTo: string;
  /** Qué quería hacer la persona: ajusta el título. */
  reason?: string;
  onClose?: () => void;
  /** `card` se incrusta en la página; `modal` se abre al pulsar una acción. */
  variant?: 'card' | 'modal';
}

export default function JoinPrompt({ returnTo, reason, onClose, variant = 'modal' }: Props) {
  const router = useRouter();
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (variant !== 'modal' || !onClose) return;
    ref.current?.querySelector<HTMLButtonElement>('button.close')?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose, variant]);

  const go = (path: '/login' | '/register') => {
    rememberReturnTo(returnTo);
    router.push(path);
  };

  const body = (
    <>
      <span className="join-prompt-icon" aria-hidden>
        <Icon name="heart" />
      </span>
      <h2 id="joinPromptTitle">{reason ?? t('join.title')}</h2>
      <p>{t('join.copy')}</p>
      <div className="join-prompt-actions">
        <button className="primary" type="button" onClick={() => go('/register')}>
          {t('join.createAccount')}
        </button>
        <button className="secondary" type="button" onClick={() => go('/login')}>
          {t('join.signIn')}
        </button>
      </div>
      {variant === 'modal' && onClose ? (
        <button className="text-link join-prompt-explore" type="button" onClick={onClose}>
          {t('join.keepExploring')}
        </button>
      ) : null}
    </>
  );

  if (variant === 'card') {
    return <section className="join-prompt card">{body}</section>;
  }

  return (
    <div ref={ref} className="modal join-prompt join-prompt-modal" role="dialog" aria-modal="true" aria-labelledby="joinPromptTitle">
      <button className="close" type="button" onClick={onClose} aria-label={t('common.close')}>
        <Icon name="x" />
      </button>
      {body}
    </div>
  );
}
