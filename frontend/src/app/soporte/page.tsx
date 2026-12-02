'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ensureAccessToken } from '@/lib/auth';
import ProfileShell from '@/components/wy/ProfileShell';
import Icon from '@/components/wy/Icon';
import {
  createSupportTicket,
  listMySupportTickets,
  SUPPORT_BODY_MAX_LENGTH,
  SUPPORT_BODY_MIN_LENGTH,
  SUPPORT_CATEGORIES,
  type SupportCategory,
  type SupportStatus,
  type SupportTicket,
} from '@/lib/support';
import { SkeletonList } from '@/components/wy/PageSkeleton';
import { useI18n } from '@/components/providers/I18nProvider';
import { localeFor } from '@/lib/i18n/format';

type Tab = 'new' | 'mine';
type Filter = SupportStatus | 'ALL';

const FILTERS: { id: Filter; labelKey: string }[] = [
  { id: 'ALL', labelKey: 'support.filter.all' },
  { id: 'OPEN', labelKey: 'support.filter.open' },
  { id: 'IN_PROGRESS', labelKey: 'support.filter.inProgress' },
  { id: 'RESOLVED', labelKey: 'support.filter.resolved' },
  { id: 'CLOSED', labelKey: 'support.filter.closed' },
];

const CATEGORY_KEYS: Record<SupportCategory, string> = {
  ACCOUNT: 'support.category.ACCOUNT',
  MODERATION: 'support.category.MODERATION',
  STORY: 'support.category.STORY',
  BUG: 'support.category.BUG',
  PRIVACY: 'support.category.PRIVACY',
  OTHER: 'support.category.OTHER',
};

const STATUS_KEYS: Record<SupportStatus, string> = {
  OPEN: 'support.status.OPEN',
  IN_PROGRESS: 'support.status.IN_PROGRESS',
  RESOLVED: 'support.status.RESOLVED',
  CLOSED: 'support.status.CLOSED',
};

function formatDate(value: string | null, locale: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function statusClass(status: SupportStatus): string {
  if (status === 'RESOLVED') return 'published';
  if (status === 'IN_PROGRESS') return 'featured';
  return 'draft';
}

export default function SupportPage() {
  const router = useRouter();
  const { t, language } = useI18n();
  const dateLocale = localeFor(language);

  const [tab, setTab] = useState<Tab>('new');
  const [category, setCategory] = useState<SupportCategory>('ACCOUNT');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [formError, setFormError] = useState('');
  const [formNotice, setFormNotice] = useState('');

  const [filter, setFilter] = useState<Filter>('ALL');
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [listError, setListError] = useState('');
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async (status: Filter, cursor?: string) => {
    if (!cursor) {
      setListError('');
      setLoading(true);
    } else {
      setLoadingMore(true);
    }

    const result = await listMySupportTickets({
      status: status === 'ALL' ? undefined : status,
      cursor,
      limit: 20,
    });

    if (result.status === 'ok') {
      setTickets((prev) =>
        cursor ? [...prev, ...result.data.items] : result.data.items,
      );
      setNextCursor(result.data.nextCursor);
    } else {
      setListError(result.message);
      if (!cursor) setTickets([]);
    }

    setLoaded(true);
    setLoading(false);
    setLoadingMore(false);
  }, []);

  useEffect(() => {
    void (async () => {
      if (!(await ensureAccessToken())) {
        router.replace('/login');
        return;
      }
      void load(filter);
    })();
  }, [filter, load, router]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (sending) return;

    const text = body.trim();
    if (text.length < SUPPORT_BODY_MIN_LENGTH) {
      setFormError(t('support.form.tooShort', { min: SUPPORT_BODY_MIN_LENGTH }));
      return;
    }

    setSending(true);
    setFormError('');
    setFormNotice('');

    const result = await createSupportTicket({ category, body: text });

    setSending(false);

    if (result.status !== 'ok') {
      setFormError(result.message);
      return;
    }

    setBody('');
    setFormNotice(t('support.form.sent'));
    setTab('mine');
    setFilter('ALL');
    void load('ALL');
  };

  return (
    <ProfileShell>
      <section className="screen">
        <div className="screen-heading">
          <div>
            <h1>{t('support.title')}</h1>
            <p>{t('support.subtitle')}</p>
          </div>
          <button className="ghost" type="button" onClick={() => router.push('/cuenta')}>
            {t('support.back')}
          </button>
        </div>

        {formNotice ? (
          <p className="auth-success" role="status">
            {formNotice}
          </p>
        ) : null}

        <div className="segmented" role="tablist" aria-label={t('support.tabsAria')}>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'new'}
            className={tab === 'new' ? 'active' : undefined}
            onClick={() => setTab('new')}
          >
            {t('support.tab.new')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'mine'}
            className={tab === 'mine' ? 'active' : undefined}
            onClick={() => {
              setTab('mine');
              if (!loaded) void load(filter);
            }}
          >
            {t('support.tab.mine')}
          </button>
        </div>

        {tab === 'new' ? (
          <form className="editor card" onSubmit={(event) => void submit(event)}>
            {formError ? (
              <p className="auth-error" role="alert" style={{ marginTop: 0 }}>
                {formError}
              </p>
            ) : null}
            <label htmlFor="support-category">{t('support.form.category')}</label>
            <select
              id="support-category"
              className="field"
              value={category}
              onChange={(event) => setCategory(event.target.value as SupportCategory)}
              disabled={sending}
            >
              {SUPPORT_CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {t(CATEGORY_KEYS[item])}
                </option>
              ))}
            </select>

            <label htmlFor="support-body">{t('support.form.body')}</label>
            <textarea
              id="support-body"
              className="field"
              minLength={SUPPORT_BODY_MIN_LENGTH}
              maxLength={SUPPORT_BODY_MAX_LENGTH}
              required
              value={body}
              onChange={(event) => setBody(event.target.value)}
              placeholder={t('support.form.placeholder')}
              disabled={sending}
            />
            <span className="char-count">
              {body.length}/{SUPPORT_BODY_MAX_LENGTH}
            </span>

            <div className="moderation-context" style={{ marginTop: 14 }}>
              {t('support.form.security')}
            </div>

            <div className="editor-actions">
              <span className="char-count" />
              <div>
                <button className="primary" type="submit" disabled={sending}>
                  {sending ? t('support.form.sending') : t('support.form.submit')}
                </button>
              </div>
            </div>
          </form>
        ) : (
          <>
            <div className="filter-row" role="group" aria-label={t('support.filterAria')}>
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

            {listError ? (
              <div className="auth-error" role="alert">
                {listError}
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

            {!loading && !listError && tickets.length === 0 ? (
              <div className="empty card">
                <div className="empty-icon">
                  <Icon name="mail" />
                </div>
                <h2>{t('support.empty.title')}</h2>
                <p>{t('support.empty.copy')}</p>
                <button className="secondary" type="button" onClick={() => setTab('new')}>
                  {t('support.tab.new')}
                </button>
              </div>
            ) : null}

            <div className="stack">
              {tickets.map((ticket) => (
                <article className="card pad moderation-case" key={ticket.id}>
                  <div>
                    <div className="moderation-case-tags">
                      <span className={`status-pill ${statusClass(ticket.status)}`}>
                        {t(STATUS_KEYS[ticket.status])}
                      </span>
                      <span className="tag">{t(CATEGORY_KEYS[ticket.category])}</span>
                    </div>
                    <h2>{t(CATEGORY_KEYS[ticket.category])}</h2>
                    <p className="hint">
                      {t('support.sentAt', { date: formatDate(ticket.createdAt, dateLocale) })}
                      {ticket.resolvedAt
                        ? t('support.resolvedAt', { date: formatDate(ticket.resolvedAt, dateLocale) })
                        : ''}
                    </p>
                    <p className="moderation-reason">{ticket.body}</p>
                    {ticket.resolutionNote ? (
                      <p className="moderation-context">
                        <b>{t('support.reply')}</b> {ticket.resolutionNote}
                      </p>
                    ) : null}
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
                {loadingMore ? t('common.loading') : t('support.loadMore')}
              </button>
            ) : null}
          </>
        )}
      </section>
    </ProfileShell>
  );
}
