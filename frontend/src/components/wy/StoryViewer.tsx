'use client';

import { useEffect, useRef, useState } from 'react';
import Icon from './Icon';
import Avatar from './Avatar';
import CommentSection from './CommentSection';
import JoinPrompt from './JoinPrompt';
import VisualStoryCard from './VisualStoryCard';
import { viewStory, type MyStory } from '@/lib/stories';
import { useI18n } from '@/components/providers/I18nProvider';
import { localeFor } from '@/lib/i18n/format';

interface Props {
  storyId?: string;
  /** Si ya viene cargada la historia, no se vuelve a pedir al servidor. */
  story?: MyStory;
  /** Título provisional mientras carga (resumen del feed). */
  title?: string;
  onClose: () => void;
  onNotify?: (message: string) => void;
  /** 'modal' dibuja su propia caja (Feed, Explorar, Siguiendo); 'inline' va dentro de otro contenedor (buscador). */
  variant?: 'modal' | 'inline' | 'page';
  /** Lectura sin sesión (enlace compartido): los comentarios se sustituyen por una invitación. */
  guest?: { returnTo: string };
}

function initialsOf(name?: string | null) {
  if (!name) return '?';
  return name.trim().slice(0, 2).toUpperCase();
}

function formatDate(value: string, locale: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' }).format(
    date,
  );
}

/** Lectores abiertos: evita que el «atrás» de un desmontaje cierre el siguiente. */
let openReaders = 0;

export default function StoryViewer({
  storyId,
  story: initial,
  title,
  onClose,
  onNotify,
  variant = 'modal',
  guest,
}: Props) {
  const { t, language } = useI18n();
  const [story, setStory] = useState<MyStory | null>(initial ?? null);
  const [busy, setBusy] = useState(!initial);
  const [error, setError] = useState('');
  const [warningRevealed, setWarningRevealed] = useState(!initial?.contentWarning);
  const [commentUpdateId, setCommentUpdateId] = useState('all');
  const [translationView, setTranslationView] = useState<{ key: string; translated: boolean }>({
    key: '',
    translated: true,
  });
  const onCloseRef = useRef(onClose);

  // En la página pública el conmutador vive fuera del lector; aquí solo se
  // aplica la traducción en tarjetas/lector modal y en el buscador.
  const translation = variant === 'page' ? null : story?.translations?.[language] ?? null;
  const viewKey = `${story?.id ?? ''}:${language}`;
  const translated = Boolean(translation) && (translationView.key === viewKey ? translationView.translated : true);
  const visibleTitle = translated && translation ? translation.title : story?.title ?? title ?? t('story.label');

  useEffect(() => {
    setWarningRevealed(!story?.contentWarning);
  }, [story?.id, story?.contentWarning]);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (variant !== 'modal') return;
    const previousOverflow = document.body.style.overflow;
    // Al bloquear el scroll del documento desaparece la barra de desplazamiento
    // y el contenido centrado se desplaza. Reservamos su ancho para que el
    // lector lateral se abra sin saltos ni franjas vacías.
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    const previousPaddingRight = document.body.style.paddingRight;
    const marker = 'withyoulyStoryReader';
    const previousState = window.history.state;
    document.body.style.overflow = 'hidden';
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }
    openReaders += 1;
    if (!previousState?.[marker]) {
      window.history.pushState({ ...(previousState ?? {}), [marker]: true }, '');
    }

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
    };
    const onPop = () => onCloseRef.current();

    window.addEventListener('keydown', onKey);
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('popstate', onPop);
      document.body.style.overflow = previousOverflow;
      document.body.style.paddingRight = previousPaddingRight;
      openReaders -= 1;
      // En modo estricto React desmonta y vuelve a montar el efecto: se espera un
      // ciclo para no cerrar el lector recién abierto con el «atrás» del primero.
      window.setTimeout(() => {
        if (openReaders === 0 && window.history.state?.[marker]) window.history.back();
      }, 0);
    };
  }, [variant]);

  useEffect(() => {
    if (initial || !storyId) return;
    let active = true;
    setBusy(true);
    setError('');
    void viewStory(storyId).then((result) => {
      if (!active) return;
      setBusy(false);
      if (result.status === 'ok') {
        setStory(result.data);
      } else {
        setError(result.message);
      }
    });
    return () => {
      active = false;
    };
  }, [storyId, initial]);

  const body = (
    <div className={`story-reader${story?.contentWarning && !warningRevealed ? ' sensitive-locked' : ''}`}>
      {error ? (
        <div className="auth-error" role="alert">
          {error}
        </div>
      ) : null}
      {busy ? <p className="hint">{t('story.loading')}</p> : null}

      {story ? (
        <>
          {variant === 'inline' ? (
            <div className="story-reader-author">
              <Avatar
                initials={initialsOf(story.author?.name)}
                avatarUrl={story.author?.avatarUrl}
                size="sm"
              />
              <div>
                <b>{story.author?.name ?? t('story.unknownAuthor')}</b>
                <span className="hint">
                  {story.status === 'WITHDRAWN'
                    ? t('story.withdrawn')
                    : `${formatDate(story.updatedAt, localeFor(language))} · ${t(
                        story.updates.length === 1 ? 'story.stages.one' : 'story.stages.many',
                        { count: story.updates.length },
                      )}`}
                </span>
              </div>
            </div>
          ) : null}

          {story.status === 'WITHDRAWN' ? (
            <div className="withdrawn-story" role="status">
              <span className="withdrawn-story-icon">
                <Icon name="lock" />
              </span>
              <h2>{story.title}</h2>
              <p>{t('story.withdrawnCopy')}</p>
            </div>
          ) : (
            <>
              {story.contentWarning && !warningRevealed ? (
                <div className="content-warning-gate">
                  <span className="content-warning-icon"><Icon name="shield" /></span>
                  <div>
                    <b>{t('post.warning')}</b>
                    <p>{story.contentWarning}</p>
                    <button className="secondary" type="button" onClick={() => setWarningRevealed(true)}>
                      {t('post.viewContent')}
                    </button>
                  </div>
                </div>
              ) : null}

              {story.contentWarning ? (
                <div className="content-warning">
                  <Icon name="shield" />
                  <span>
                    <b>{t('post.warning')}</b>
                    {story.contentWarning}
                  </span>
                </div>
              ) : null}
              {story.musicLabel ? (
                <div className="music-chip viewer-music-chip">
                  <Icon name="music" />
                  <div>
                    <b>{story.musicLabel}</b>
                    <small>{t('story.music')}</small>
                  </div>
                </div>
              ) : null}
              {translation ? (
                <div className="post-tags story-viewer-translation">
                  <button
                    className="tag translation-toggle"
                    type="button"
                    onClick={() => setTranslationView({ key: viewKey, translated: !translated })}
                  >
                    {translated ? t('post.viewOriginal') : t('post.viewTranslation')}
                  </button>
                </div>
              ) : null}
              <div className="story-timeline">
                {story.updates.map((stage, index) => {
                  const last = index === story.updates.length - 1;
                  const stageContent =
                    translated && translation
                      ? translation.stages?.[index] ?? (index === 0 ? translation.content : stage.content)
                      : stage.content;
                  return (
                    <article key={stage.id} className={`story-stage${last ? ' last' : ''}`}>
                      <span className="story-stage-dot" aria-hidden />
                      <div className="story-stage-head">
                        <span className="story-stage-tag">
                          {t('story.stageLabel', { order: stage.stageOrder })}
                        </span>
                        <span className="hint">{formatDate(stage.createdAt, localeFor(language))}</span>
                      </div>
                      {index > 0 && (stage.title || stage.updateKind) ? (
                        <div className="story-stage-heading">
                          {stage.updateKind ? <span className="tag update">{stage.updateKind}</span> : null}
                          {stage.title ? <h3>{stage.title}</h3> : null}
                        </div>
                      ) : null}
                      {index === 0 && story.visualCardTheme ? (
                        <VisualStoryCard
                          theme={story.visualCardTheme}
                          title={visibleTitle}
                          text={stageContent}
                          mediaUrl={stage.mediaUrl}
                          category={story.categories[0]}
                          author={story.author?.name}
                        />
                      ) : (
                        <>
                          {stageContent ? <p className="story-stage-text">{stageContent}</p> : null}
                          {stage.mediaUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={stage.mediaUrl} alt="" className="post-media" />
                          ) : null}
                        </>
                      )}
                      {stage.audioUrl ? (
                        // eslint-disable-next-line jsx-a11y/media-has-caption
                        <audio controls src={stage.audioUrl} className="post-audio" />
                      ) : null}
                      {stage.transcript ? (
                        <details className="story-transcript">
                          <summary>{t('post.transcript')}</summary>
                          <p>{stage.transcript}</p>
                        </details>
                      ) : null}
                    </article>
                  );
                })}
              </div>

              {guest ? (
                <JoinPrompt
                  variant="card"
                  returnTo={guest.returnTo}
                  reason={t('story.join.comments')}
                />
              ) : (
              <div className="story-reader-comments">
                <label className="comment-scope-select">
                  {t('story.commentsScope')}
                  <select
                    value={commentUpdateId}
                    onChange={(event) => setCommentUpdateId(event.target.value)}
                  >
                    <option value="all">{t('story.allStory')}</option>
                    {story.updates.map((stage) => (
                      <option key={stage.id} value={stage.id}>
                        {t('story.stageLabel', { order: stage.stageOrder })}
                      </option>
                    ))}
                  </select>
                </label>
                <CommentSection
                  key={commentUpdateId}
                  storyId={story.id}
                  updateId={commentUpdateId === 'all' ? undefined : commentUpdateId}
                  onNotify={onNotify}
                  commentsPaused={story.commentsPaused}
                />
              </div>
              )}
            </>
          )}
        </>
      ) : null}
    </div>
  );

  if (variant === 'modal') {
    return (
      <div className="modal story-viewer" role="dialog" aria-modal="true" aria-label={t('story.label')}>
        <div className="modal-head">
          <div>
            <h2>{visibleTitle}</h2>
            <p>
              {story
                ? story.status === 'WITHDRAWN'
                  ? `${story.author?.name ? `${story.author.name} · ` : ''}${t('story.withdrawn')}`
                  : `${story.author?.name ? `${story.author.name} · ` : ''}${t(
                      story.updates.length === 1 ? 'story.stages.one' : 'story.stages.many',
                      { count: story.updates.length },
                    )}`
                : t('common.loading')}
            </p>
          </div>
          <button className="close" type="button" onClick={onClose} aria-label={t('common.close')}>
            <Icon name="x" />
          </button>
        </div>
        {body}
      </div>
    );
  }

  if (variant === 'page') {
    return <div className="story-viewer story-viewer-page">{body}</div>;
  }

  return (
    <div className="story-viewer story-viewer-inline" role="dialog" aria-modal="true" aria-label={t('story.label')}>
      <div className="story-viewer-inline-head">
        <button className="action-link" type="button" onClick={onClose}>
          <Icon name="chevron" /> {t('story.backToResults')}
        </button>
        <span className="hint">
          {story
            ? story.status === 'WITHDRAWN'
              ? t('story.withdrawn')
              : t(story.updates.length === 1 ? 'story.stages.one' : 'story.stages.many', {
                  count: story.updates.length,
                })
            : ''}
        </span>
      </div>
      <h2 className="story-viewer-inline-title">{visibleTitle}</h2>
      {body}
    </div>
  );
}