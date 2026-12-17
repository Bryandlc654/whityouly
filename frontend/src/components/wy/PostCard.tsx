'use client';

import { useEffect, useRef, useState } from 'react';
import Avatar from './Avatar';
import Icon from './Icon';
import VisualStoryCard from './VisualStoryCard';
import type { FeedStory } from './feedData';
import { useI18n } from '@/components/providers/I18nProvider';
import { taxonomyLabel } from '@/lib/i18n/taxonomy';

interface PostCardProps {
  story: FeedStory;
  supported: boolean;
  saved: boolean;
  followingAuthor: boolean;
  followingStory: boolean;
  /** Relato propio: no se ofrece "seguir autor" y se marca su estado. */
  isOwn?: boolean;
  /** Primer relato de "Para ti": se destaca como tendencia, igual que la demo. */
  featured?: boolean;
  statusLabel?: 'DRAFT' | 'PUBLISHED';
  /** Relato propio recién publicado: se marca como reciente en el feed. */
  recent?: boolean;
  /** Imagen/audio de la apertura, para relatos sin texto. */
  mediaUrl?: string | null;
  audioUrl?: string | null;
  /** Total de acompañamientos exacto (tras una acción propia). */
  supportCount?: number;
  onSupport: () => void;
  onSave: () => void;
  onFollowAuthor: () => void;
  onFollowStory: () => void;
  onOpenMenu: () => void;
  onPlay: () => void;
  onAuthor: () => void;
  onComment: () => void;
  onOpenStory: () => void;
  onShare: () => void;
}

export default function PostCard({
  story,
  supported,
  saved,
  followingAuthor,
  followingStory,
  isOwn = false,
  featured = false,
  statusLabel,
  recent = false,
  onSupport,
  onSave,
  onFollowAuthor,
  onFollowStory,
  onOpenMenu,
  onPlay,
  onAuthor,
  onComment,
  onOpenStory,
  onShare,
  mediaUrl,
  audioUrl,
  supportCount,
}: PostCardProps) {
  const { t, language } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const [translated, setTranslated] = useState(Boolean(story.translation));
  const [warningRevealed, setWarningRevealed] = useState(!story.contentWarning);
  const textRef = useRef<HTMLParagraphElement>(null);
  const [textOverflows, setTextOverflows] = useState(false);

  // "Read full story" solo tiene sentido si el texto no cabe en la vista
  // previa. Se mide el recorte real (no una estimación por caracteres) y se
  // vuelve a comprobar al cambiar el ancho: el número de líneas depende de él.
  useEffect(() => {
    const element = textRef.current;
    if (!element || expanded) return;

    const measure = () => setTextOverflows(element.scrollHeight > element.clientHeight + 1);
    measure();

    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [expanded, story.text, translated]);

  const visibleTitle = translated && story.translation ? story.translation.title : story.title;
  const visibleText = translated && story.translation ? story.translation.content : story.text;

  return (
    <article
      className={`post card${featured ? ' featured-post' : ''}${story.contentWarning && !warningRevealed ? ' sensitive-locked' : ''}`}
    >
      {featured ? (
        <div className="featured-ribbon">
          <Icon name="sparkle" /> {t('feed.trending')}
        </div>
      ) : null}
      <div className="post-head">
        <Avatar initials={story.initials} />
        <div>
          <div className="post-author">
            <button className="author-name" type="button" onClick={onAuthor}>
              {story.author}
            </button>
            {isOwn ? (
              statusLabel !== 'PUBLISHED' ? <span className="tag update">{t('common.draft')}</span> : null
            ) : (
              <button
                type="button"
                aria-pressed={followingAuthor}
                title={t('post.followAuthorHint')}
                onClick={onFollowAuthor}
              >
                {followingAuthor ? t('common.following') : t('post.followAuthor')}
              </button>
            )}
          </div>
          <div className="post-time">{story.time}</div>
        </div>
        <button className="more-btn" type="button" onClick={onOpenMenu} aria-label={t('post.moreOptions')}>
          <Icon name="more" />
        </button>
      </div>

      <div className="post-tags">
        <span className="tag">{taxonomyLabel(language, 'category', story.category)}</span>
        {recent ? <span className="tag update">{t('post.recent')}</span> : null}
        {story.updateKind && story.updateKind !== t('post.story') ? (
          <span className="tag update">{story.updateKind}</span>
        ) : null}
        {story.translation ? (
          <button className="tag translation-toggle" type="button" onClick={() => setTranslated((value) => !value)}>
            {translated ? t('post.viewOriginal') : t('post.viewTranslation')}
          </button>
        ) : null}
        {followingStory ? <span className="tag hope">{t('post.followingStoryTag')}</span> : null}
      </div>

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

      <div className="post-body">
      {story.contentWarning ? (
        <div className="content-warning">
          <Icon name="shield" />
          <span>
            <b>{t('post.warning')}</b>
            {story.contentWarning}
          </span>
        </div>
      ) : null}

      {story.visualCardTheme ? (
        <>
          <VisualStoryCard
            theme={story.visualCardTheme}
            title={visibleTitle}
            text={visibleText}
            mediaUrl={mediaUrl}
            category={story.category}
            author={story.author}
            compact
          />
          <button className="post-more" type="button" onClick={onOpenStory}>
            {t('post.openFull')}
          </button>
        </>
      ) : (
        <>
          <h2>{visibleTitle}</h2>
          {story.text ? (
            <>
              <p ref={textRef} className={`post-text ${expanded ? '' : 'clamp'}`}>
                {visibleText}
              </p>
              {!expanded && textOverflows && (
                <button className="post-more" type="button" onClick={() => setExpanded(true)}>
                  {t('post.readMore')}
                </button>
              )}
            </>
          ) : null}
          {mediaUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={mediaUrl} alt={story.title} className="post-media" />
          ) : null}
        </>
      )}
      {story.stageCount && story.stageCount > 1 && !story.visualCardTheme ? (
        <button className="post-more" type="button" onClick={onOpenStory}>
          {t('post.fullHistory', { count: story.stageCount })}
        </button>
      ) : null}
      {audioUrl ? (
        // eslint-disable-next-line jsx-a11y/media-has-caption
        <audio controls src={audioUrl} className="post-audio" />
      ) : null}
      {story.transcript ? (
        <details className="story-transcript">
          <summary>{t('post.transcript')}</summary>
          <p>{story.transcript}</p>
        </details>
      ) : null}

      {story.musicLabel || story.music ? (
        <div className="music-chip">
          <button className="play" type="button" onClick={onPlay} aria-label={t('post.play')}>
            <Icon name="play" />
          </button>
          <div>
            <b>{story.musicLabel ?? story.music}</b>
            <small>{t('post.musicPreview')}</small>
          </div>
        </div>
      ) : null}
      </div>

      {(() => {
        // `story.support` ya incluye el apoyo propio del servidor: no se suma
        // otra vez. Tras pulsar, `supportCount` es el valor autoritativo.
        const support = supportCount ?? story.support;
        return (
          <div className="post-stats" hidden={!support && !story.comments}>
            <span className="support-summary" hidden={!support}>
              <span className="support-heart" aria-hidden="true">
                <Icon name="heart" />
              </span>
              <span>{t(support === 1 ? 'post.supportOne' : 'post.supportCount', { count: support })}</span>
            </span>
            <button type="button" onClick={onComment} hidden={!story.comments}>
              {t(story.comments === 1 ? 'post.commentOne' : 'post.commentCount', { count: story.comments })}
            </button>
          </div>
        );
      })()}

      <div className="post-actions">
        <button
          className={`support-action${supported ? ' on' : ''}`}
          type="button"
          onClick={onSupport}
          aria-pressed={supported}
          aria-label={t('post.withYou')}
        >
          <Icon name="heart" />
          <span className="action-label">{t('post.withYou')}</span>
        </button>
        <button type="button" onClick={onComment} aria-label={t('post.comment')}>
          <Icon name="message" />
          <span className="action-label">{t('post.comment')}</span>
        </button>
        {isOwn ? (
          <button className={saved ? 'on' : undefined} type="button" onClick={onSave} aria-label={t('post.save')}>
            <Icon name="bookmark" />
            <span className="action-label">{t('post.save')}</span>
          </button>
        ) : (
          <button
            className={followingStory ? 'on' : undefined}
            type="button"
            onClick={onFollowStory}
            aria-pressed={followingStory}
            title={t('post.followHint')}
          >
            <Icon name="trend" />
            <span className="action-label">{followingStory ? t('post.followingStory') : t('post.followStory')}</span>
          </button>
        )}
        <button type="button" onClick={onShare} aria-label={t('post.share')}>
          <Icon name="share" />
          <span className="action-label">{t('post.share')}</span>
        </button>
      </div>
    </article>
  );
}
