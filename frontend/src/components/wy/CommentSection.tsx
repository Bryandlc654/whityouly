'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Icon from './Icon';
import Avatar from './Avatar';
import AutoGrowTextarea from './AutoGrowTextarea';
import { useKeyboardInsets } from '@/lib/useKeyboardInsets';
import {
  createComment,
  deleteComment,
  editComment,
  getCommentDraft,
  listComments,
  reportComment,
  saveCommentDraft,
  toggleHelpful,
  REPORT_REASONS,
  type ReportReason,
  type StoryComment,
} from '@/lib/comments';
import { useI18n } from '@/components/providers/I18nProvider';
import { timeAgo } from '@/lib/i18n/format';

interface Props {
  storyId: string;
  updateId?: string;
  onNotify?: (message: string) => void;
  commentsPaused?: boolean;
}

export default function CommentSection({
  storyId,
  updateId,
  onNotify,
  commentsPaused = false,
}: Props) {
  const { t } = useI18n();
  const [comments, setComments] = useState<StoryComment[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [commentCount, setCommentCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [localNote, setLocalNote] = useState('');

  const [draft, setDraft] = useState('');
  const [draftReady, setDraftReady] = useState(false);
  const savedDraftRef = useRef('');
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [reportFor, setReportFor] = useState<string | null>(null);

  const notify = onNotify ?? ((message: string) => setLocalNote(message));

  // Mantiene el campo de comentario por encima del teclado virtual en móvil.
  useKeyboardInsets();

  const load = useCallback(
    async (reset = true, cursor?: string | null) => {
      if (!reset) {
        if (loadingMoreRef.current) return;
        loadingMoreRef.current = true;
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      setError('');
      const result = await listComments(
        storyId,
        reset ? undefined : (cursor ?? undefined),
        updateId,
      );
      if (result.status !== 'ok') {
        setError(result.message);
        setLoading(false);
        if (!reset) {
          loadingMoreRef.current = false;
          setLoadingMore(false);
        }
        return;
      }

      setComments((prev) => {
        const base = reset ? [] : prev;
        const seen = new Set(base.map((comment) => comment.id));
        return [...base, ...result.data.items.filter((comment) => !seen.has(comment.id))].sort(
          (a, b) => a.createdAt.localeCompare(b.createdAt),
        );
      });
      setNextCursor(result.data.nextCursor);
      setCommentCount(result.data.commentCount);
      setLoading(false);
      if (!reset) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    },
    [storyId, updateId],
  );

  useEffect(() => {
    void load(true);
  }, [load]);

  // El borrador vive en el servidor: sobrevive a recargas y cambios de
  // dispositivo sin mezclarse con el de otra persona.
  useEffect(() => {
    let active = true;
    setDraftReady(false);
    setDraft('');
    savedDraftRef.current = '';

    void getCommentDraft(storyId).then((result) => {
      if (!active) return;
      if (result.status === 'ok') {
        setDraft(result.data.content);
        savedDraftRef.current = result.data.content;
      }
      setDraftReady(true);
    });

    return () => {
      active = false;
    };
  }, [storyId]);

  useEffect(() => {
    if (!draftReady || busy) return;
    if (draft === savedDraftRef.current) return;

    const timer = setTimeout(() => {
      void saveCommentDraft(storyId, draft).then((result) => {
        // Se conserva el texto local para no mover el cursor mientras se
        // escribe; el servidor ya guardó su versión saneada.
        if (result.status === 'ok') savedDraftRef.current = draft;
      });
    }, 900);

    return () => clearTimeout(timer);
  }, [busy, draft, draftReady, storyId]);

  const submit = async (content: string, parentId?: string) => {
    if (!content.trim() || busy) return;
    setBusy(true);
    setError('');
    const result = await createComment(storyId, { content: content.trim(), parentId, storyUpdateId: updateId });
    setBusy(false);

    if (result.status === 'ok') {
      setDraft('');
      savedDraftRef.current = '';
      setReplyDraft('');
      setReplyingTo(null);
      await load(true);
      notify(t('comments.toast.published'));
      return;
    }
    setError(result.message);
  };

  const saveEdit = async (id: string) => {
    if (!editDraft.trim() || busy) return;
    setBusy(true);
    setError('');
    const result = await editComment(id, editDraft.trim());
    setBusy(false);

    if (result.status === 'ok') {
      setEditingId(null);
      await load(true);
      notify(t('comments.toast.edited'));
      return;
    }
    setError(result.message);
  };

  const remove = async (id: string) => {
    setBusy(true);
    setError('');
    const result = await deleteComment(id);
    setBusy(false);

    if (result.status === 'ok') {
      await load(true);
      notify(t('comments.toast.deleted'));
      return;
    }
    setError(result.message);
  };

  const report = async (id: string, reason: ReportReason) => {
    setBusy(true);
    setError('');
    const result = await reportComment(id, reason);
    setBusy(false);

    setReportFor(null);
    if (result.status === 'ok') {
      notify(t('comments.toast.reported'));
      return;
    }
    setError(result.message);
  };

  const markHelpful = async (id: string) => {
    setBusy(true);
    setError('');
    const result = await toggleHelpful(id);
    setBusy(false);

    if (result.status === 'ok') {
      setComments((prev) =>
        prev.map((item) =>
          item.id === id
            ? { ...item, helpfulByMe: result.data.helpful, helpfulCount: result.data.count }
            : item,
        ),
      );
      notify(result.data.helpful ? t('comments.helpfulMarked') : t('comments.helpfulRemoved'));
      return;
    }
    setError(result.message);
  };

  const topLevel = comments.filter((comment) => !comment.parentId);
  const replyMap = new Map<string, StoryComment[]>();
  for (const comment of comments) {
    if (!comment.parentId) continue;
    const list = replyMap.get(comment.parentId) ?? [];
    list.push(comment);
    replyMap.set(comment.parentId, list);
  }

  const renderComment = (comment: StoryComment, isReply = false) => {
    const editing = editingId === comment.id;
    const replying = replyingTo === comment.id;
    const reporting = reportFor === comment.id;

    return (
      <div key={comment.id} className={`comment-item ${comment.deleted ? 'deleted' : ''}`}>
        <div className="comment-head">
          <Avatar initials={comment.author.name.trim().slice(0, 2).toUpperCase()} avatarUrl={comment.author.avatarUrl} size="sm" />
          <div>
            <b>{comment.author.name}</b>
            <span className="hint">{timeAgo(t, comment.createdAt)}</span>
            {comment.isOwn ? <span className="tag update">{t('common.you')}</span> : null}
          </div>
        </div>

        {editing ? (
          <div className="comment-edit">
            <AutoGrowTextarea
              className="field"
              rows={1}
              value={editDraft}
              maxLength={2000}
              aria-label={t('comments.edit')}
              onChange={(event) => setEditDraft(event.target.value)}
            />
            <div className="modal-actions" style={{ marginTop: 6 }}>
              <button className="ghost" type="button" onClick={() => setEditingId(null)} disabled={busy}>
                {t('common.cancel')}
              </button>
              <button className="primary sm" type="button" onClick={() => void saveEdit(comment.id)} disabled={busy || editDraft.trim().length === 0}>
                {t('common.save')}
              </button>
            </div>
          </div>
        ) : comment.deleted ? (
          <p className="comment-deleted">{t('comments.deleted')}</p>
        ) : (
          <p className="comment-body">{comment.content}</p>
        )}

        {!comment.deleted ? (
          <div className="comment-actions">
            {!commentsPaused && !isReply ? (
              <button
                type="button"
                className="action-link"
                onClick={() => {
                  setReplyingTo(replying ? null : comment.id);
                  setReportFor(null);
                }}
              >
                <Icon name="message" /> {t('comments.reply')}
              </button>
            ) : null}
            {comment.isOwn ? (
              <>
                <button
                  type="button"
                  className="action-link"
                  onClick={() => {
                    setEditingId(comment.id);
                    setEditDraft(comment.content ?? '');
                  }}
                  disabled={busy}
                >
                  <Icon name="edit" /> {t('comments.edit')}
                </button>
                <button type="button" className="action-link danger" onClick={() => void remove(comment.id)} disabled={busy}>
                  <Icon name="trash" /> {t('comments.delete')}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className={`action-link${comment.helpfulByMe ? ' on' : ''}`}
                  onClick={() => void markHelpful(comment.id)}
                  disabled={busy}
                  aria-pressed={comment.helpfulByMe}
                >
                  <Icon name={comment.helpfulByMe ? 'heart' : 'sparkle'} /> {t('comments.helpful')}
                  {comment.helpfulCount > 0 ? ` · ${comment.helpfulCount}` : ''}
                </button>
                <button
                  type="button"
                  className="action-link danger"
                  onClick={() => setReportFor(reporting ? null : comment.id)}
                >
                  <Icon name="flag" /> {t('comments.report')}
                </button>
              </>
            )}
          </div>
        ) : null}

        {replying && !commentsPaused ? (
          <div className="reply-composer">
            <AutoGrowTextarea
              className="field"
              rows={1}
              value={replyDraft}
              maxLength={2000}
              aria-label={t('comments.reply')}
              placeholder={t('comments.replyPlaceholder')}
              onChange={(event) => setReplyDraft(event.target.value)}
            />
            <div className="modal-actions" style={{ marginTop: 6 }}>
              <button className="ghost" type="button" onClick={() => setReplyingTo(null)} disabled={busy}>
                {t('common.cancel')}
              </button>
              <button
                className="primary sm"
                type="button"
                onClick={() => void submit(replyDraft, comment.id)}
                disabled={busy || replyDraft.trim().length === 0}
              >
                {t('comments.reply')}
              </button>
            </div>
          </div>
        ) : null}

        {reporting ? (
          <div className="report-reasons">
            <span className="hint">{t('comments.reportWhy')}</span>
            <div className="chip-row">
              {REPORT_REASONS.map((reason) => (
                <button key={reason} type="button" className="chip" onClick={() => void report(comment.id, reason)} disabled={busy}>
                  {t(`report.reason.${reason}`)}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {(replyMap.get(comment.id) ?? []).map((reply) => (
          <div key={reply.id} className="comment-reply">
            {renderComment(reply, true)}
          </div>
        ))}
      </div>
    );
  };

  return (
    <section className="comments" aria-label={t('common.comments')}>
      <div className="comments-head">
        <h3 className="comments-title">
          {commentCount === 1
            ? t('comments.countOne', { count: commentCount })
            : t('comments.countMany', { count: commentCount })}
        </h3>
      </div>

      {localNote ? <p className="hint">{localNote}</p> : null}
      {error ? (
        <p className="auth-error" role="alert" style={{ marginTop: 8 }}>
          {error}
        </p>
      ) : null}

      {commentsPaused ? (
        <div className="moderation-context" role="status">
          <Icon name="lock" /> {t('comments.paused')}
          {draft.trim() ? t('comments.pausedDraft') : ''}
        </div>
      ) : (
        <div className="comment-composer">
          <AutoGrowTextarea
            className="field"
            rows={1}
            value={draft}
            maxLength={2000}
            aria-label={t('comments.writeAria')}
            placeholder={
              draftReady
                ? t('comments.composePlaceholder')
                : t('comments.draftLoading')
            }
            onChange={(event) => setDraft(event.target.value)}
            disabled={!draftReady}
          />
          <button
            className="primary sm"
            type="button"
            onClick={() => void submit(draft)}
            disabled={busy || !draftReady || draft.trim().length === 0}
          >
            <Icon name="send" /> {t('post.comment')}
          </button>
        </div>
      )}

      {loading ? <p className="hint">{t('comments.loading')}</p> : null}

      <div className="comment-list">
        {topLevel.length > 0 ? topLevel.map((comment) => renderComment(comment)) : !loading && !error ? (
          <p className="hint" style={{ padding: '8px 0' }}>
            {commentsPaused
              ? t('comments.emptyPaused')
              : t('comments.emptyFirst')}
          </p>
        ) : null}
      </div>

      {nextCursor ? (
        <button
          className="btn-outline"
          type="button"
          disabled={busy || loadingMore}
          onClick={() => void load(false, nextCursor)}
        >
          {loadingMore ? t('comments.loading') : t('comments.loadMore')}
        </button>
      ) : null}
    </section>
  );
}