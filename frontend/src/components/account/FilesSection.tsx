'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { deleteFile, formatBytes, listFiles, uploadFile, type MediaFile } from '@/lib/files';
import Icon from '@/components/wy/Icon';
import { useI18n } from '@/components/providers/I18nProvider';

type Status = { kind: 'ok' | 'error'; text: string } | null;

export default function FilesSection({ usage }: { usage: { characters: number; media: number } }) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<MediaFile[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const result = await listFiles();

    if (result.status === 'ok') {
      setItems(result.data.items);
      setCursor(result.data.nextCursor);
      setStatus(null);
    } else {
      setStatus({ kind: 'error', text: result.message });
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function loadMore() {
    if (!cursor) return;
    setLoadingMore(true);
    const result = await listFiles(cursor);

    if (result.status === 'ok') {
      setItems((prev) => [...prev, ...result.data.items]);
      setCursor(result.data.nextCursor);
    } else {
      setStatus({ kind: 'error', text: result.message });
    }

    setLoadingMore(false);
  }

  async function upload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Se limpia el input para poder volver a elegir el mismo archivo después.
    event.target.value = '';
    if (!file) return;

    setUploading(true);
    setStatus(null);

    const result = await uploadFile(file);
    setUploading(false);

    if (result.status === 'ok') {
      setItems((prev) => [result.data, ...prev]);
      setStatus({ kind: 'ok', text: t('files.uploaded') });
      return;
    }

    setStatus({ kind: 'error', text: result.message });
  }

  async function remove(id: string) {
    setPendingDelete(id);
    setStatus(null);

    const result = await deleteFile(id);
    setPendingDelete(null);

    if (result.status === 'ok') {
      setItems((prev) => prev.filter((item) => item.id !== id));
      setStatus({ kind: 'ok', text: t('files.deleted') });
      return;
    }

    setStatus({ kind: 'error', text: result.message });
  }

  return (
    <section aria-labelledby="archivos-title" className="card pad stack">
      <div className="row-between">
        <h2 id="archivos-title" className="h-section" style={{ margin: 0 }}>
          {t('files.title')}
        </h2>
        <button
          type="button"
          className="primary"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
        >
          {uploading ? t('files.uploading') : t('files.upload')}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(event) => void upload(event)}
          className="hidden"
          aria-label={t('files.upload')}
        />
      </div>

      <p className="hint" style={{ margin: 0 }}>
        {t(items.length === 1 ? 'files.countOne' : 'files.countMany', {
          count: items.length,
          usage: usage.media,
        })}{' '}
        {t('files.formats')}
      </p>

      {status ? (
        <p
          role="status"
          className={status.kind === 'ok' ? 'auth-success' : 'auth-error'}
          style={{ margin: 0 }}
        >
          {status.text}
        </p>
      ) : null}

      {loading ? <p className="hint">{t('files.loading')}</p> : null}

      {!loading && items.length === 0 && !status ? (
        <div className="empty card">
          <div className="empty-icon">
            <Icon name="book" />
          </div>
          <h2>{t('files.emptyTitle')}</h2>
          <p>{t('files.emptyCopy')}</p>
        </div>
      ) : null}

      <ul className="file-grid" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {items.map((file) => (
          <li key={file.id} className="file-tile">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={file.fileUrl}
              alt={file.originalName ?? t('files.libraryFileAlt')}
              loading="lazy"
            />
            <div className="file-meta">
              <span className="name" title={file.originalName ?? undefined}>
                {file.originalName ?? t('files.noName')}
              </span>
              <span className="sz">
                {formatBytes(file.sizeBytes)}
                {file.width && file.height ? ` · ${file.width}×${file.height}` : ''}
              </span>
              {file.entityType !== 'NONE' ? <span className="badge-use">{t('files.inUse')}</span> : null}
              <button
                type="button"
                className="link-danger"
                onClick={() => void remove(file.id)}
                disabled={pendingDelete === file.id}
              >
                {pendingDelete === file.id ? t('files.deleting') : t('files.delete')}
              </button>
            </div>
          </li>
        ))}
      </ul>

      {cursor ? (
        <div>
          <button
            type="button"
            className="btn-outline"
            onClick={() => void loadMore()}
            disabled={loadingMore}
          >
            {loadingMore ? t('common.loading') : t('files.loadMore')}
          </button>
        </div>
      ) : null}
    </section>
  );
}
