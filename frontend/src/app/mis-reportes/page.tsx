'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ensureAccessToken } from '@/lib/auth';
import ProfileShell from '@/components/wy/ProfileShell';
import {
  listMyReports,
  type MyReport,
  type MyReportStatus,
} from '@/lib/reports';
import { SkeletonList } from '@/components/wy/PageSkeleton';
import { useI18n } from '@/components/providers/I18nProvider';
import { localeFor } from '@/lib/i18n/format';

type Filter = MyReportStatus | 'ALL';

const FILTERS: { id: Filter; labelKey: string }[] = [
  { id: 'ALL', labelKey: 'myReports.filter.all' },
  { id: 'PENDING', labelKey: 'myReports.filter.pending' },
  { id: 'IN_REVIEW', labelKey: 'myReports.filter.inReview' },
  { id: 'RESOLVED', labelKey: 'myReports.filter.resolved' },
  { id: 'REJECTED', labelKey: 'myReports.filter.dismissed' },
];

type Translate = (key: string, vars?: Record<string, string | number>) => string;

function formatDate(value: string | null, locale: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function statusLabel(status: MyReportStatus, t: Translate): string {
  if (status === 'PENDING') return t('myReports.status.pending');
  if (status === 'IN_REVIEW') return t('myReports.status.inReview');
  if (status === 'RESOLVED') return t('myReports.status.resolved');
  return t('myReports.status.dismissed');
}

function statusClass(status: MyReportStatus): string {
  if (status === 'RESOLVED') return 'published';
  if (status === 'IN_REVIEW') return 'featured';
  return 'draft';
}

function typeLabel(type: string, t: Translate): string {
  if (type === 'STORY') return t('myReports.type.STORY');
  if (type === 'COMMENT') return t('myReports.type.COMMENT');
  if (type === 'CHARACTER') return t('myReports.type.CHARACTER');
  if (type === 'USER') return t('myReports.type.USER');
  if (type === 'CREATION') return t('myReports.type.CREATION');
  return t('myReports.type.other');
}

function targetLabel(report: MyReport, t: Translate): string {
  if (report.target?.title) return report.target.title;
  if (report.target?.authorName) {
    return t('myReports.targetBy', {
      type: typeLabel(report.reportedType, t),
      author: report.target.authorName,
    });
  }
  return typeLabel(report.reportedType, t);
}

export default function MyReportsPage() {
  const router = useRouter();
  const { t, language } = useI18n();
  const dateLocale = localeFor(language);

  const [filter, setFilter] = useState<Filter>('ALL');
  const [reports, setReports] = useState<MyReport[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(
    async (status: Filter, cursor?: string) => {
      if (!cursor) setError('');
      if (!cursor) setLoading(true);
      else setLoadingMore(true);

      const result = await listMyReports({
        status: status === 'ALL' ? undefined : status,
        cursor,
        limit: 20,
      });

      if (result.status === 'ok') {
        setReports((prev) =>
          cursor ? [...prev, ...result.data.items] : result.data.items,
        );
        setNextCursor(result.data.nextCursor);
      } else {
        setError(result.message);
        if (!cursor) setReports([]);
      }

      setLoading(false);
      setLoadingMore(false);
    },
    [],
  );

  useEffect(() => {
    void (async () => {
      if (!(await ensureAccessToken())) {
        router.replace('/login');
        return;
      }
      void load(filter);
    })();
  }, [filter, load, router]);

  const empty = !loading && !error && reports.length === 0;

  return (
    <ProfileShell>
      <section className="screen">
        <div className="screen-back">
          <button className="ghost" type="button" onClick={() => router.push('/ayuda')}>
            {t('myReports.back')}
          </button>
          <div>
            <h1>{t('myReports.title')}</h1>
            <p>{t('myReports.subtitle')}</p>
          </div>
        </div>

        {empty ? (
          <div className="empty-state">
            <p>{t('myReports.empty')}</p>
            <button className="secondary" type="button" onClick={() => router.push('/ayuda')}>
              {t('myReports.emptyCta')}
            </button>
          </div>
        ) : (
          <>
            <div className="filter-row" role="group" aria-label={t('myReports.filterAria')}>
              {FILTERS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`filter-pill ${filter === item.id ? 'active' : ''}`.trim()}
                  aria-pressed={filter === item.id}
                  onClick={() => setFilter(item.id)}
                >
                  {t(item.labelKey)}
                </button>
              ))}
            </div>

            {loading ? <SkeletonList count={2} /> : null}

            {error ? (
              <div className="auth-error" role="alert">
                {error}
                <button
                  className="text-link"
                  type="button"
                  style={{ marginLeft: 8 }}
                  onClick={() => void load(filter)}
                >
                  {t('common.retry')}
                </button>
              </div>
            ) : null}

            <div className="stack">
              {reports.map((report) => (
                <article className="card pad moderation-case" key={report.id}>
                  <div>
                    <div className="moderation-case-tags">
                      <span className={`status-pill ${statusClass(report.status)}`}>
                        {statusLabel(report.status, t)}
                      </span>
                      <span className="tag">{typeLabel(report.reportedType, t)}</span>
                    </div>
                    <h2>{targetLabel(report, t)}</h2>
                    <p className="hint">
                      {report.target?.authorName
                        ? t('myReports.publishedBy', { author: report.target.authorName })
                        : ''}
                      {t('myReports.sentAt', { date: formatDate(report.createdAt, dateLocale) })}
                      {report.resolvedAt
                        ? t('myReports.resolvedAt', { date: formatDate(report.resolvedAt, dateLocale) })
                        : ''}
                    </p>
                    <p className="moderation-reason">
                      <b>{t('myReports.reason')}</b> {report.reason}
                    </p>
                    {report.resolution ? (
                      <p className="moderation-context">{report.resolution}</p>
                    ) : (
                      <p className="moderation-context">
                        {report.status === 'IN_REVIEW'
                          ? t('myReports.inReviewCopy')
                          : t('myReports.pendingCopy')}
                      </p>
                    )}
                  </div>
                </article>
              ))}
            </div>

            {nextCursor ? (
              <button
                className="btn-outline"
                type="button"
                disabled={loadingMore}
                onClick={() => {
                  if (!nextCursor || loadingMore) return;
                  void load(filter, nextCursor);
                }}
              >
                {loadingMore ? t('common.loading') : t('myReports.loadMore')}
              </button>
            ) : null}
          </>
        )}
      </section>
    </ProfileShell>
  );
}
