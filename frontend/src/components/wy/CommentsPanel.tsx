'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Icon from './Icon';
import Avatar from './Avatar';
import { ACCOMPANIMENT_LABELS, type StoryAccompaniment } from '@/lib/stories';
import {
  createComment,
  deleteComment,
  editComment,
  listComments,
  reportComment,
  toggleHelpful,
  REPORT_REASONS,
  type ReportReason,
  type StoryComment,
} from '@/lib/comments';
import { useI18n } from '@/components/providers/I18nProvider';
import { timeAgo } from '@/lib/i18n/format';

interface Props {
  storyId: string;
  title: string;
  author: string;
  viewerName?: string;
  viewerAvatarUrl?: string | null;
  /** Cómo prefiere que le acompañen quien publicó (v58). */
  accompaniment?: string | null;
  commentsPaused?: boolean;
  onClose: () => void;
  onNotify?: (message: string) => void;
}

const initials = (name: string) => name.trim().slice(0, 2).toUpperCase();

/** Paneles abiertos: evita que el «atrás» de un desmontaje cierre el siguiente. */
let openCommentPanels = 0;

/**
 * Panel lateral de comentarios con el marcado de v58 (#commentsLayer):
 * fondo, encabezado, conversación con respuestas y redacción fija abajo.
 */
export default function CommentsPanel({ storyId, title, author, viewerName, viewerAvatarUrl, accompaniment, commentsPaused = false, onClose, onNotify }: Props) {
  const { t } = useI18n();
  const preference = accompaniment ? ACCOMPANIMENT_LABELS[accompaniment as StoryAccompaniment] : undefined;
  const [comments, setComments] = useState<StoryComment[]>([]);
  const [count, setCount] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<StoryComment | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [openReplies, setOpenReplies] = useState<Set<string>>(new Set());
  const [reportFor, setReportFor] = useState<string | null>(null);
  const [deleteFor, setDeleteFor] = useState<string | null>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const onCloseRef = useRef(onClose);
  const likeBusyRef = useRef(false);
  const notify = onNotify ?? (() => undefined);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const load = useCallback(async (reset = true, cursor?: string | null) => {
    if (!reset) {
      if (loadingMoreRef.current) return;
      loadingMoreRef.current = true;
      setLoadingMore(true);
    } else {
      setLoading(true);
    }
    const result = await listComments(storyId, reset ? undefined : (cursor ?? undefined));
    if (!reset) {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
    setLoading(false);
    if (result.status !== 'ok') {
      setError(result.message);
      return;
    }
    setError('');
    setComments((prev) => {
      const base = reset ? [] : prev;
      const seen = new Set(base.map((comment) => comment.id));
      return [...base, ...result.data.items.filter((comment) => !seen.has(comment.id))].sort(
        (a, b) => a.createdAt.localeCompare(b.createdAt),
      );
    });
    setNextCursor(result.data.nextCursor);
    setCount(result.data.commentCount);
  }, [storyId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  // El panel ocupa la pantalla en móvil. Se registra una entrada de historial
  // para que el botón «atrás» del teléfono lo cierre en lugar de salir del feed.
  useEffect(() => {
    const marker = 'withyoulyCommentsPanel';
    const previousState = window.history.state;
    openCommentPanels += 1;
    if (!previousState?.[marker]) {
      window.history.pushState({ ...(previousState ?? {}), [marker]: true }, '');
    }

    const onPop = () => onCloseRef.current();
    window.addEventListener('popstate', onPop);

    return () => {
      window.removeEventListener('popstate', onPop);
      openCommentPanels -= 1;
      // Si se cerró con la X o el fondo, se retira la entrada ficticia. El
      // pequeño retraso evita que un remontaje de React la elimine dos veces.
      window.setTimeout(() => {
        if (openCommentPanels === 0 && window.history.state?.[marker]) {
          window.history.back();
        }
      }, 0);
    };
  }, []);

  // Ajusta el panel al teclado virtual. `100dvh` no siempre se reduce en iOS;
  // con visualViewport se calcula la altura realmente visible y el espacio que
  // ocupa el teclado, y el CSS del panel usa esas variables.
  useEffect(() => {
    const root = document.documentElement;
    const viewport = window.visualViewport;

    const apply = () => {
      const layoutHeight = window.innerHeight;
      const visualHeight = viewport?.height ?? layoutHeight;
      const offsetTop = viewport?.offsetTop ?? 0;
      const keyboardInset = Math.max(0, layoutHeight - visualHeight - offsetTop);

      root.style.setProperty('--visual-height', `${visualHeight}px`);
      root.style.setProperty('--keyboard-inset', `${keyboardInset}px`);
    };

    apply();
    const raf = window.requestAnimationFrame(apply);
    window.addEventListener('resize', apply);
    window.addEventListener('orientationchange', apply);
    viewport?.addEventListener('resize', apply);
    viewport?.addEventListener('scroll', apply);

    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', apply);
      window.removeEventListener('orientationchange', apply);
      viewport?.removeEventListener('resize', apply);
      viewport?.removeEventListener('scroll', apply);
      root.style.removeProperty('--visual-height');
      root.style.removeProperty('--keyboard-inset');
    };
  }, []);

  const submit = async () => {
    const content = text.trim();
    if (!content || busy) return;
    setBusy(true);
    const wasEditing = Boolean(editingId);
    const target = replyTo;
    const result = wasEditing
      ? await editComment(editingId!, content)
      : await createComment(storyId, { content, parentId: target ? target.parentId ?? target.id : undefined });
    setBusy(false);
    if (result.status !== 'ok') {
      setError(result.message);
      return;
    }

    if (wasEditing) {
      setComments((prev) =>
        prev.map((comment) => (comment.id === result.data.id ? result.data : comment)),
      );
    } else {
      // La API ordena de más antiguo a más nuevo y pagina de 50 en 50: insertar
      // localmente garantiza que el comentario recién publicado se vea siempre.
      setComments((prev) =>
        prev.some((comment) => comment.id === result.data.id) ? prev : [...prev, result.data],
      );
      setCount((prev) => prev + 1);
      if (target) {
        setOpenReplies((prev) => new Set(prev).add(target.parentId ?? target.id));
      }
    }

    setText('');
    setReplyTo(null);
    setEditingId(null);
    notify(wasEditing ? t('comments.toast.edited') : t('comments.toast.published'));
  };

  const like = async (comment: StoryComment) => {
    if (comment.isOwn || likeBusyRef.current) return;
    likeBusyRef.current = true;
    const result = await toggleHelpful(comment.id);
    likeBusyRef.current = false;
    if (result.status !== 'ok') {
      setError(result.message);
      return;
    }
    setComments((prev) =>
      prev.map((item) =>
        item.id === comment.id ? { ...item, helpfulByMe: result.data.helpful, helpfulCount: result.data.count } : item,
      ),
    );
  };

  const confirmDelete = async () => {
    if (!deleteFor) return;
    const targetId = deleteFor;
    setBusy(true);
    const result = await deleteComment(targetId);
    setBusy(false);
    setDeleteFor(null);
    if (result.status !== 'ok') {
      setError(result.message);
      return;
    }
    setComments((prev) =>
      prev.map((comment) =>
        comment.id === targetId
          ? { ...comment, deleted: true, content: null, helpfulCount: 0, helpfulByMe: false }
          : comment,
      ),
    );
    setCount((prev) => Math.max(0, prev - 1));
    notify(t('comments.toast.deleted'));
  };

  const report = async (id: string, reason: ReportReason) => {
    const result = await reportComment(id, reason);
    setReportFor(null);
    if (result.status === 'ok') notify(t('comments.toast.reported'));
    else setError(result.message);
  };

  const topLevel = comments.filter((comment) => !comment.parentId);
  const replies = (id: string) => comments.filter((comment) => comment.parentId === id);

  const renderComment = (comment: StoryComment, isReply = false) => {
    const children = isReply ? [] : replies(comment.id);
    return (
      <article
        key={comment.id}
        className={`conversation-comment ${isReply ? 'conversation-reply' : ''}`}
        id={`comment-${comment.id}`}
      >
        <Avatar initials={initials(comment.author.name)} avatarUrl={comment.author.avatarUrl} size="md" />
        <div className="conversation-copy">
          <div className="conversation-author">
            <b>{comment.author.name}</b>
            {comment.author.name === author ? <span>{t('comments.authorTag')}</span> : null}
          </div>
          <p>{comment.deleted ? t('comments.deleted') : comment.content}</p>
          {!comment.deleted ? (
            <div className="conversation-meta">
              <span>{timeAgo(t, comment.createdAt)}</span>
              {!isReply && !commentsPaused ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setReplyTo(comment);
                    textRef.current?.focus();
                  }}
                >
                  {t('comments.reply')}
                </button>
              ) : null}
              {comment.isOwn ? (
                <>
                  {!commentsPaused ? (
                    <button
                      type="button"
                      onClick={() => {
                        setReplyTo(null);
                        setEditingId(comment.id);
                        setText(comment.content ?? '');
                        textRef.current?.focus();
                      }}
                    >
                      {t('comments.edit')}
                    </button>
                  ) : null}
                  <button type="button" onClick={() => setDeleteFor(comment.id)}>
                    {t('comments.delete')}
                  </button>
                </>
              ) : (
                <button type="button" onClick={() => setReportFor(reportFor === comment.id ? null : comment.id)}>
                  {t('comments.report')}
                </button>
              )}
            </div>
          ) : null}
          {reportFor === comment.id ? (
            <div className="filter-row">
              {REPORT_REASONS.map((reason) => (
                <button key={reason} type="button" className="filter-pill" onClick={() => void report(comment.id, reason)}>
                  {t(`report.reason.${reason}`)}
                </button>
              ))}
            </div>
          ) : null}
          {children.length ? (
            <>
              <button
                type="button"
                className="view-replies"
                aria-expanded={openReplies.has(comment.id)}
                onClick={() =>
                  setOpenReplies((prev) => {
                    const next = new Set(prev);
                    if (next.has(comment.id)) next.delete(comment.id);
                    else next.add(comment.id);
                    return next;
                  })
                }
              >
                {openReplies.has(comment.id) ? t('comments.hideReplies') : t('comments.viewReplies', { count: children.length })}
              </button>
              <div className="conversation-replies" hidden={!openReplies.has(comment.id)}>
                {children.map((child) => renderComment(child, true))}
              </div>
            </>
          ) : null}
        </div>
        {!comment.deleted && !comment.isOwn ? (
          <button
            type="button"
            className={`conversation-like ${comment.helpfulByMe ? 'active' : ''}`}
            aria-label={t('comments.helpfulAria')}
            aria-pressed={comment.helpfulByMe}
            onClick={() => void like(comment)}
          >
            <Icon name="heart" />
            <small>{comment.helpfulCount}</small>
          </button>
        ) : null}
      </article>
    );
  };

  return (
    <div id="commentsLayer">
      <button className="conversation-backdrop" type="button" aria-label={t('comments.closeAria')} onClick={onClose} />
      <section className="conversation-panel" role="dialog" aria-modal="true" aria-labelledby="conversationTitle">
        <div className="panel-handle" aria-hidden="true" />
        <header className="conversation-heading">
          <div>
            <h2 id="conversationTitle" tabIndex={-1}>
              {t('common.comments')} <span>{count}</span>
            </h2>
            <p>
              {author} · {title}
            </p>
          </div>
          <button className="icon-btn" type="button" aria-label={t('comments.closeButtonAria')} onClick={onClose}>
            <Icon name="x" />
          </button>
        </header>
        <div className="conversation-body" tabIndex={-1}>
          {preference ? (
            <p className="accompaniment-note">
              <Icon name="message" />
              <span>
                <b>{t('comments.accompanimentTitle')}</b>
                {preference}
              </span>
            </p>
          ) : null}
          {loading ? <p>{t('comments.loading')}</p> : null}
          {!loading && !error && !commentsPaused && topLevel.length === 0 ? <p>{t('comments.empty')}</p> : null}
          {commentsPaused ? (
            <p className="moderation-context" role="status">
              <Icon name="lock" /> {t('comments.paused')}
            </p>
          ) : null}
          {error ? (
            <p className="auth-error" role="alert">
              {error}
            </p>
          ) : null}
          {topLevel.map((comment) => renderComment(comment))}
          {nextCursor ? (
            <button
              className="btn-outline"
              type="button"
              disabled={loadingMore || busy}
              onClick={() => void load(false, nextCursor)}
            >
              {loadingMore ? t('comments.loading') : t('comments.loadMore')}
            </button>
          ) : null}
        </div>
        <div className="comment-delete-confirm" hidden={!deleteFor}>
          <p>{t('comments.deleteConfirm')}</p>
          <button className="ghost" type="button" onClick={() => setDeleteFor(null)}>
            {t('comments.keep')}
          </button>
          <button className="ghost danger" type="button" onClick={() => void confirmDelete()} disabled={busy}>
            {t('comments.delete')}
          </button>
        </div>
        {!commentsPaused ? (
          <form
            className="conversation-compose"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
          <div className="reply-context" hidden={!replyTo && !editingId}>
            <span>{editingId ? t('comments.editing') : replyTo ? t('comments.replyingTo', { name: replyTo.author.name }) : ''}</span>
            <button
              type="button"
              className="icon-btn"
              aria-label={t('comments.cancelReplyAria')}
              onClick={() => {
                setReplyTo(null);
                setEditingId(null);
                setText('');
              }}
            >
              <Icon name="x" />
            </button>
          </div>
          <div className="conversation-field">
            <Avatar initials={initials(viewerName ?? t('common.you'))} avatarUrl={viewerAvatarUrl} size="md" />
            <textarea
              ref={textRef}
              rows={1}
              maxLength={1200}
              placeholder={t('comments.placeholder')}
              aria-label={t('comments.writeAria')}
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
            <button className="text-link" type="submit" disabled={busy}>
              {t('common.publish')}
            </button>
            </div>
          </form>
        ) : null}
      </section>
    </div>
  );
}
