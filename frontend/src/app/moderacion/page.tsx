'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { API_URL } from '@/lib/api';
import { fetchAccount, type Account } from '@/lib/account';
import { ensureAccessToken, authFetch, logout as endSession } from '@/lib/auth';
import type { CharacterSummary } from '@/components/feed/types';
import WyFrame, { type WyRoute } from '@/components/wy/Shell';
import RightRail from '@/components/wy/RightRail';
import Icon from '@/components/wy/Icon';
import { Sheet, type SheetRow } from '@/components/wy/Overlays';
import AdminStepUp from '@/components/admin/AdminStepUp';
import { useI18n } from '@/components/providers/I18nProvider';
import { localeFor } from '@/lib/i18n/format';
import {
  createModerationDecision,
  listAdminAppeals,
  listAdminReports,
  listModerationActions,
  resolveAdminAppeal,
  revertModerationAction,
  type AdminReport,
  type Appeal,
  type AppealStatus,
  type ModerationAction,
  type ModerationActionKind,
  type ModerationDecision,
  type ReportStatus,
} from '@/lib/moderation';

type Tab = 'reports' | 'appeals' | 'history';
type ReportFilter = ReportStatus | 'ALL';
type AppealFilter = AppealStatus | 'ALL';
type HistoryFilter = 'ALL' | 'ACTIVE' | 'REVERTED';

const ALLOWED_ROLES = new Set(['MODERATOR', 'ADMIN', 'SUPERADMIN']);
const PAGE_SIZE = 30;

type Translate = (key: string, vars?: Record<string, string | number>) => string;

const REPORT_STATUS_KEYS: Record<ReportStatus, string> = {
  PENDING: 'admin.mod.status.PENDING',
  IN_REVIEW: 'admin.mod.status.IN_REVIEW',
  RESOLVED: 'admin.mod.status.RESOLVED',
  REJECTED: 'admin.mod.status.REJECTED',
};

const APPEAL_STATUS_KEYS: Record<AppealStatus, string> = {
  PENDING: 'admin.mod.status.PENDING',
  ACCEPTED: 'admin.mod.status.ACCEPTED',
  REJECTED: 'moderation.appealStatus.REJECTED',
};

const ACTION_KEYS: Record<ModerationActionKind, string> = {
  DISMISS: 'admin.mod.action.DISMISS',
  HIDE: 'admin.mod.action.HIDE',
  SUSPEND: 'admin.mod.action.SUSPEND',
  RESTORE: 'admin.mod.action.RESTORE',
  DELETE: 'admin.mod.action.DELETE',
};

function initialsOf(name?: string | null) {
  if (!name) return '?';
  return name.trim().slice(0, 2).toUpperCase();
}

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

function statusLabel(t: Translate, status: ReportStatus): string {
  return t(REPORT_STATUS_KEYS[status]);
}

function appealStatusLabel(t: Translate, status: AppealStatus): string {
  return t(APPEAL_STATUS_KEYS[status]);
}

function actionLabel(t: Translate, action: ModerationActionKind): string {
  return t(ACTION_KEYS[action]);
}

function typeLabel(t: Translate, type: string | null): string {
  if (type === 'STORY') return t('admin.mod.type.STORY');
  if (type === 'COMMENT') return t('admin.mod.type.COMMENT');
  if (type === 'CHARACTER') return t('myReports.type.CHARACTER');
  if (type === 'USER') return t('myReports.type.USER');
  if (type === 'CREATION') return t('myReports.type.CREATION');
  return t('myReports.type.other');
}

export default function ModerationPage() {
  const router = useRouter();
  const { t, language } = useI18n();
  const locale = localeFor(language);

  const [character, setCharacter] = useState<CharacterSummary | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [checking, setChecking] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [fatal, setFatal] = useState('');

  const [tab, setTab] = useState<Tab>('reports');

  const [reportFilter, setReportFilter] = useState<ReportFilter>('PENDING');
  const [reports, setReports] = useState<AdminReport[]>([]);
  const [reportsCursor, setReportsCursor] = useState<string | null>(null);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [reportsError, setReportsError] = useState('');

  const [appealFilter, setAppealFilter] = useState<AppealFilter>('PENDING');
  const [appeals, setAppeals] = useState<Appeal[]>([]);
  const [appealsCursor, setAppealsCursor] = useState<string | null>(null);
  const [appealsLoading, setAppealsLoading] = useState(false);
  const [appealsError, setAppealsError] = useState('');

  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('ALL');
  const [actions, setActions] = useState<ModerationAction[]>([]);
  const [actionsCursor, setActionsCursor] = useState<string | null>(null);
  const [actionsLoading, setActionsLoading] = useState(false);
  const [actionsError, setActionsError] = useState('');

  const [decisionReport, setDecisionReport] = useState<AdminReport | null>(null);
  const [decisionAction, setDecisionAction] = useState<ModerationDecision>('DISMISS');
  const [decisionReason, setDecisionReason] = useState('');
  const [decisionError, setDecisionError] = useState('');
  const [decisionBusy, setDecisionBusy] = useState(false);

  const [revertTarget, setRevertTarget] = useState<ModerationAction | null>(null);
  const [revertReason, setRevertReason] = useState('');
  const [revertError, setRevertError] = useState('');
  const [revertBusy, setRevertBusy] = useState(false);

  const [appealTarget, setAppealTarget] = useState<{
    appeal: Appeal;
    status: 'ACCEPTED' | 'REJECTED';
  } | null>(null);
  const [appealNote, setAppealNote] = useState('');
  const [appealError, setAppealError] = useState('');
  const [appealBusy, setAppealBusy] = useState(false);

  const [sheet, setSheet] = useState<{ title: string; rows: SheetRow[] } | null>(null);
  const [toast, setToast] = useState('');
  const [summaryHidden, setSummaryHidden] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2600);
  }, []);

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );

  useEffect(() => {
    let active = true;

    const bootstrap = async () => {
      if (!(await ensureAccessToken())) {
        router.replace('/login');
        return;
      }

      const [accountResult, meResponse] = await Promise.all([
        fetchAccount(),
        authFetch(`${API_URL}/characters/me`).catch(() => null),
      ]);

      if (!active) return;

      if (accountResult.status !== 'ok') {
        setFatal(accountResult.message);
        setChecking(false);
        return;
      }

      if (
        !ALLOWED_ROLES.has(accountResult.data.role) ||
        accountResult.data.status !== 'ACTIVE'
      ) {
        setForbidden(true);
        setChecking(false);
        return;
      }

      setAccount(accountResult.data);

      if (meResponse?.ok) {
        try {
          setCharacter(await meResponse.json());
        } catch {
          /* el marco funciona sin avatar */
        }
      }

      setChecking(false);
    };

    void bootstrap();

    return () => {
      active = false;
    };
  }, [router]);

  const loadReports = useCallback(
    async (cursor?: string) => {
      if (!cursor) setReportsError('');
      setReportsLoading(true);

      const result = await listAdminReports({
        cursor,
        status: reportFilter === 'ALL' ? undefined : reportFilter,
        limit: PAGE_SIZE,
      });

      if (result.status === 'ok') {
        setReports((prev) =>
          cursor ? [...prev, ...result.data.items] : result.data.items,
        );
        setReportsCursor(result.data.nextCursor);
      } else {
        setReportsError(result.message);
        if (!cursor) setReports([]);
      }

      setReportsLoading(false);
    },
    [reportFilter],
  );

  const loadAppeals = useCallback(
    async (cursor?: string) => {
      if (!cursor) setAppealsError('');
      setAppealsLoading(true);

      const result = await listAdminAppeals({
        cursor,
        status: appealFilter === 'ALL' ? undefined : appealFilter,
        limit: PAGE_SIZE,
      });

      if (result.status === 'ok') {
        setAppeals((prev) =>
          cursor ? [...prev, ...result.data.items] : result.data.items,
        );
        setAppealsCursor(result.data.nextCursor);
      } else {
        setAppealsError(result.message);
        if (!cursor) setAppeals([]);
      }

      setAppealsLoading(false);
    },
    [appealFilter],
  );

  const loadActions = useCallback(
    async (cursor?: string) => {
      if (!cursor) setActionsError('');
      setActionsLoading(true);

      const result = await listModerationActions({
        cursor,
        status: historyFilter,
        limit: PAGE_SIZE,
      });

      if (result.status === 'ok') {
        setActions((prev) =>
          cursor ? [...prev, ...result.data.items] : result.data.items,
        );
        setActionsCursor(result.data.nextCursor);
      } else {
        setActionsError(result.message);
        if (!cursor) setActions([]);
      }

      setActionsLoading(false);
    },
    [historyFilter],
  );

  useEffect(() => {
    if (checking || forbidden || fatal) return;
    if (tab === 'reports') void loadReports();
  }, [checking, forbidden, fatal, tab, reportFilter, loadReports]);

  useEffect(() => {
    if (checking || forbidden || fatal) return;
    if (tab === 'appeals') void loadAppeals();
  }, [checking, forbidden, fatal, tab, appealFilter, loadAppeals]);

  useEffect(() => {
    if (checking || forbidden || fatal) return;
    if (tab === 'history') void loadActions();
  }, [checking, forbidden, fatal, tab, historyFilter, loadActions]);

  const logout = useCallback(async () => {
    if (await endSession()) {
      router.push('/login');

    }
  }, [router]);

  const openAccount = () => {
    setSheet({
      title: t('nav.account'),
      rows: [
        { label: t('accountMenu.goToFeed'), icon: 'home', onClick: () => router.push('/feed') },
        { label: t('nav.myProfile'), icon: 'settings', onClick: () => router.push('/cuenta') },
        { label: t('nav.logout'), icon: 'user', danger: true, onClick: () => void logout() },
      ],
    });
  };

  const navigate = (route: WyRoute) => {
    switch (route) {
      case 'home':
        router.push('/feed');
        break;
      case 'explore':
        router.push('/explorar');
        break;
      case 'my-stories':
        router.push('/mis-relatos');
        break;
      case 'following':
        router.push('/siguiendo');
        break;
      case 'profile':
        router.push('/cuenta');
        break;
      case 'mood':
        router.push('/mi-diario');
        break;
      case 'pulso':
        router.push('/pulso');
        break;
      case 'tree':
        router.push('/mi-arbol');
        break;
      case 'help':
        router.push('/ayuda');
        break;
      default:
        notify(t('common.comingSoon'));
    }
  };

  const openDecision = (report: AdminReport) => {
    setDecisionReport(report);
    setDecisionAction(
      report.reportedType === 'STORY' || report.reportedType === 'COMMENT'
        ? 'HIDE'
        : 'DISMISS',
    );
    setDecisionReason('');
    setDecisionError('');
  };

  const submitDecision = async () => {
    if (!decisionReport || decisionBusy) return;
    const reason = decisionReason.trim();
    if (reason.length < 5) {
      setDecisionError(t('admin.mod.reasonMin'));
      return;
    }

    setDecisionBusy(true);
    setDecisionError('');

    const result = await createModerationDecision(decisionReport.id, {
      action: decisionAction,
      reason,
    });

    setDecisionBusy(false);

    if (result.status === 'ok') {
      setDecisionReport(null);
      notify(t('admin.mod.decisionSaved'));
      void loadReports();
      return;
    }

    setDecisionError(result.message);
  };

  const openRevert = (action: ModerationAction) => {
    setRevertTarget(action);
    setRevertReason('');
    setRevertError('');
  };

  const submitRevert = async () => {
    if (!revertTarget || revertBusy) return;
    const reason = revertReason.trim();
    if (reason.length < 5) {
      setRevertError(t('admin.mod.revertReasonMin'));
      return;
    }

    setRevertBusy(true);
    setRevertError('');

    const result = await revertModerationAction(revertTarget.id, reason);
    setRevertBusy(false);

    if (result.status === 'ok') {
      setRevertTarget(null);
      notify(t('admin.mod.reverted'));
      void loadActions();
      void loadReports();
      return;
    }

    setRevertError(result.message);
  };

  const openAppeal = (appeal: Appeal, status: 'ACCEPTED' | 'REJECTED') => {
    setAppealTarget({ appeal, status });
    setAppealNote('');
    setAppealError('');
  };

  const submitAppeal = async () => {
    if (!appealTarget || appealBusy) return;

    setAppealBusy(true);
    setAppealError('');

    const result = await resolveAdminAppeal(appealTarget.appeal.id, {
      status: appealTarget.status,
      resolutionNote: appealNote.trim() || undefined,
    });

    setAppealBusy(false);

    if (result.status === 'ok') {
      setAppealTarget(null);
      notify(
        appealTarget.status === 'ACCEPTED'
          ? t('admin.mod.appealAccepted')
          : t('admin.mod.appealRejected'),
      );
      void loadAppeals();
      void loadActions();
      return;
    }

    setAppealError(result.message);
  };

  const reportFilters: { id: ReportFilter; labelKey: string }[] = [
    { id: 'PENDING', labelKey: 'myReports.filter.pending' },
    { id: 'IN_REVIEW', labelKey: 'myReports.filter.inReview' },
    { id: 'RESOLVED', labelKey: 'myReports.filter.resolved' },
    { id: 'ALL', labelKey: 'myReports.filter.all' },
  ];

  const appealFilters: { id: AppealFilter; labelKey: string }[] = [
    { id: 'PENDING', labelKey: 'myReports.filter.pending' },
    { id: 'ACCEPTED', labelKey: 'moderation.filter.accepted' },
    { id: 'REJECTED', labelKey: 'moderation.filter.rejected' },
    { id: 'ALL', labelKey: 'moderation.filter.allAppeals' },
  ];

  const historyFilters: { id: HistoryFilter; labelKey: string }[] = [
    { id: 'ALL', labelKey: 'moderation.filter.allHistory' },
    { id: 'ACTIVE', labelKey: 'admin.mod.active' },
    { id: 'REVERTED', labelKey: 'admin.mod.revertedFilter' },
  ];

  return (
    <WyFrame
      characterInitials={initialsOf(character?.name)}
      avatarUrl={character?.avatarUrl}
      activeRoute="profile"
      className="feed-home"
      onNavigate={navigate}
      onOpenAccount={openAccount}
      toast={toast}
      sheet={sheet ? <Sheet title={sheet.title} rows={sheet.rows} onClose={() => setSheet(null)} /> : null}
      rightRail={
        <RightRail
          summaryHidden={summaryHidden}
          onToggleSummary={() => setSummaryHidden((value) => !value)}
          onMood={() => router.push('/mi-estado')}
        />
      }
    >
      <section className="screen moderation-page">
        <div className="welcome-row">
          <div>
            <h1>{t('moderation.title')}</h1>
            <p className="muted small">{t('moderation.subtitle')}</p>
          </div>
          {account ? (
            <div className="admin-header-actions">
              {account.role === 'SUPERADMIN' ? (
                <button className="secondary" type="button" onClick={() => router.push('/admin')}>
                  <Icon name="shield" /> {t('admin.title')}
                </button>
              ) : null}
              <span className="account-badge">
                <Icon name="shield" /> {account.role}
              </span>
            </div>
          ) : null}
        </div>

        {checking ? <p className="muted small">{t('admin.checking')}</p> : null}

        {!checking && fatal ? (
          <div className="auth-error" role="alert">
            {fatal}
            <button
              className="text-link"
              type="button"
              style={{ marginLeft: 8 }}
              onClick={() => router.push('/feed')}
            >
              {t('admin.backToFeed')}
            </button>
          </div>
        ) : null}

        {!checking && forbidden ? (
          <div className="empty card">
            <div className="empty-icon">
              <Icon name="lock" />
            </div>
            <h2>{t('moderation.forbiddenTitle')}</h2>
            <p>{t('moderation.forbiddenCopy')}</p>
            <button className="primary" type="button" onClick={() => router.push('/feed')}>
              {t('admin.backToFeed')}
            </button>
          </div>
        ) : null}

        {!checking && !forbidden && !fatal ? (
          <>
            <div className="segmented" role="tablist" aria-label={t('moderation.tabsAria')}>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'reports'}
                className={tab === 'reports' ? 'active' : undefined}
                onClick={() => setTab('reports')}
              >
                {t('admin.tab.reports')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'appeals'}
                className={tab === 'appeals' ? 'active' : undefined}
                onClick={() => setTab('appeals')}
              >
                {t('admin.tab.appeals')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'history'}
                className={tab === 'history' ? 'active' : undefined}
                onClick={() => setTab('history')}
              >
                {t('admin.tab.history')}
              </button>
            </div>

            {tab === 'reports' ? (
              <>
                <div className="filter-row" role="group" aria-label={t('admin.mod.reportFilterAria')}>
                  {reportFilters.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`filter-pill ${reportFilter === item.id ? 'active' : ''}`.trim()}
                      aria-pressed={reportFilter === item.id}
                      onClick={() => setReportFilter(item.id)}
                    >
                      {t(item.labelKey)}
                    </button>
                  ))}
                </div>

                {reportsError ? (
                  <div className="auth-error" role="alert">
                    {reportsError}
                    <button
                      className="text-link"
                      type="button"
                      style={{ marginLeft: 8 }}
                      onClick={() => void loadReports()}
                    >
                      {t('common.retry')}
                    </button>
                  </div>
                ) : null}

                {reportsLoading && reports.length === 0 ? (
                  <p className="muted small">{t('admin.mod.loadingReports')}</p>
                ) : null}

                {!reportsLoading && !reportsError && reports.length === 0 ? (
                  <div className="empty card">
                    <div className="empty-icon">
                      <Icon name="check" />
                    </div>
                    <h2>{t('admin.mod.emptyReportsTitle')}</h2>
                    <p>{t('admin.mod.emptyReportsCopy')}</p>
                  </div>
                ) : null}

                <div className="stack">
                  {reports.map((report) => (
                    <article className="card pad moderation-case" key={report.id}>
                      <div className="moderation-case-head">
                        <div>
                          <div className="moderation-case-tags">
                            <span className={`status-pill ${report.status === 'RESOLVED' ? 'published' : 'draft'}`}>
                              {statusLabel(t, report.status)}
                            </span>
                            <span className="tag">{typeLabel(t, report.reportedType)}</span>
                          </div>
                          <h2>{report.target?.title ?? t('admin.mod.contentUnavailable')}</h2>
                          <p className="hint">
                            {report.target?.authorName ?? t('admin.mod.authorUnavailable')} ·{' '}
                            {t('admin.mod.reportedBy')}{' '}
                            {report.reporterCharacterName ?? t('admin.mod.someone')} ·{' '}
                            {formatDate(report.createdAt, locale)}
                          </p>
                          <p className="moderation-reason">
                            <b>{t('admin.mod.reason')}:</b> {report.reason}
                          </p>
                          {report.target?.context ? (
                            <p className="moderation-context">{report.target.context}</p>
                          ) : null}
                        </div>
                        <button className="primary" type="button" onClick={() => openDecision(report)}>
                          {t('admin.mod.review')}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>

                {reportsCursor ? (
                  <button
                    className="btn-outline"
                    type="button"
                    disabled={reportsLoading}
                    onClick={() => void loadReports(reportsCursor)}
                  >
                    {reportsLoading ? t('common.loading') : t('admin.mod.loadMoreReports')}
                  </button>
                ) : null}
              </>
            ) : null}

            {tab === 'appeals' ? (
              <>
                <div className="filter-row" role="group" aria-label={t('admin.mod.appealFilterAria')}>
                  {appealFilters.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`filter-pill ${appealFilter === item.id ? 'active' : ''}`.trim()}
                      aria-pressed={appealFilter === item.id}
                      onClick={() => setAppealFilter(item.id)}
                    >
                      {t(item.labelKey)}
                    </button>
                  ))}
                </div>

                {appealsError ? (
                  <div className="auth-error" role="alert">
                    {appealsError}
                  </div>
                ) : null}

                {appealsLoading && appeals.length === 0 ? (
                  <p className="muted small">{t('admin.mod.loadingAppeals')}</p>
                ) : null}

                {!appealsLoading && !appealsError && appeals.length === 0 ? (
                  <div className="empty card">
                    <div className="empty-icon">
                      <Icon name="check" />
                    </div>
                    <h2>{t('admin.mod.emptyAppealsTitle')}</h2>
                  </div>
                ) : null}

                <div className="stack">
                  {appeals.map((appeal) => (
                    <article className="card pad moderation-case" key={appeal.id}>
                      <div className="moderation-case-head">
                        <div>
                          <div className="moderation-case-tags">
                            <span className="tag">{appealStatusLabel(t, appeal.status)}</span>
                            <span className="tag">{typeLabel(t, appeal.targetType)}</span>
                          </div>
                          <h2>{appeal.target?.title ?? t('admin.mod.contentUnavailable')}</h2>
                          <p className="hint">
                            {appeal.appellantCharacterName ?? t('admin.mod.authorUnavailable')} ·{' '}
                            {formatDate(appeal.createdAt, locale)}
                          </p>
                          <p className="moderation-reason">{appeal.message}</p>
                          {appeal.resolutionNote ? (
                            <p className="moderation-context">
                              {t('admin.mod.answer')}: {appeal.resolutionNote}
                            </p>
                          ) : null}
                        </div>
                        {appeal.status === 'PENDING' ? (
                          <div className="moderation-actions">
                            <button
                              className="primary"
                              type="button"
                              onClick={() => openAppeal(appeal, 'ACCEPTED')}
                            >
                              {t('admin.mod.accept')}
                            </button>
                            <button
                              className="secondary"
                              type="button"
                              onClick={() => openAppeal(appeal, 'REJECTED')}
                            >
                              {t('admin.mod.reject')}
                            </button>
                          </div>
                        ) : null}
                      </div>
                    </article>
                  ))}
                </div>

                {appealsCursor ? (
                  <button
                    className="btn-outline"
                    type="button"
                    disabled={appealsLoading}
                    onClick={() => void loadAppeals(appealsCursor)}
                  >
                    {appealsLoading ? t('common.loading') : t('admin.mod.loadMoreAppeals')}
                  </button>
                ) : null}
              </>
            ) : null}

            {tab === 'history' ? (
              <>
                <div className="filter-row" role="group" aria-label={t('admin.mod.historyFilterAria')}>
                  {historyFilters.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`filter-pill ${historyFilter === item.id ? 'active' : ''}`.trim()}
                      aria-pressed={historyFilter === item.id}
                      onClick={() => setHistoryFilter(item.id)}
                    >
                      {t(item.labelKey)}
                    </button>
                  ))}
                </div>

                {actionsError ? (
                  <div className="auth-error" role="alert">
                    {actionsError}
                  </div>
                ) : null}

                {actionsLoading && actions.length === 0 ? (
                  <p className="muted small">{t('admin.mod.loadingHistory')}</p>
                ) : null}

                {!actionsLoading && !actionsError && actions.length === 0 ? (
                  <div className="empty card">
                    <div className="empty-icon">
                      <Icon name="shield" />
                    </div>
                    <h2>{t('admin.mod.emptyHistoryTitle')}</h2>
                  </div>
                ) : null}

                <div className="stack">
                  {actions.map((action) => (
                    <article className="card pad moderation-audit" key={action.id}>
                      <div className="row-between">
                        <div>
                          <div className="moderation-case-tags">
                            <span className="tag">{actionLabel(t, action.action)}</span>
                            {action.revertedAt ? (
                              <span className="status-pill draft">{t('moderation.statusReverted')}</span>
                            ) : null}
                          </div>
                          <h2>{action.target?.title ?? t('admin.mod.targetUnavailable')}</h2>
                          <p className="hint">
                            {action.actorCharacterName ?? t('admin.mod.staff')} ·{' '}
                            {formatDate(action.createdAt, locale)}
                          </p>
                          <p className="moderation-reason">
                            <b>{t('admin.mod.reason')}:</b> {action.reason}
                          </p>
                          {action.target?.context ? (
                            <p className="moderation-context">{action.target.context}</p>
                          ) : null}
                          {action.revertedAt ? (
                            <p className="moderation-context">
                              {t('admin.mod.revertedBy')}{' '}
                              {action.revertedByCharacterName ?? t('admin.mod.staff')} ·{' '}
                              {formatDate(action.revertedAt, locale)}
                              {action.revertReason ? `: ${action.revertReason}` : ''}
                            </p>
                          ) : null}
                        </div>
                        {action.canRevert ? (
                          <button className="secondary" type="button" onClick={() => openRevert(action)}>
                            {t('admin.mod.revert')}
                          </button>
                        ) : null}
                      </div>
                    </article>
                  ))}
                </div>

                {actionsCursor ? (
                  <button
                    className="btn-outline"
                    type="button"
                    disabled={actionsLoading}
                    onClick={() => void loadActions(actionsCursor)}
                  >
                    {actionsLoading ? t('common.loading') : t('admin.mod.loadMoreHistory')}
                  </button>
                ) : null}
              </>
            ) : null}
          </>
        ) : null}
      </section>

      {decisionReport ? (
        <div className="modal-layer" role="presentation">
          <form
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="decision-title"
            onSubmit={(event) => {
              event.preventDefault();
              void submitDecision();
            }}
          >
            <div className="modal-head">
              <div>
                <h2 id="decision-title">{t('moderation.decisionTitle')}</h2>
                <p>{decisionReport.target?.title ?? typeLabel(t, decisionReport.reportedType)}</p>
              </div>
              <button
                className="close"
                type="button"
                aria-label={t('common.close')}
                onClick={() => setDecisionReport(null)}
              >
                <Icon name="x" />
              </button>
            </div>

            <div className="moderation-review-context">
              <p className="hint">
                {decisionReport.target?.authorName ?? t('admin.mod.authorUnavailable')} ·{' '}
                {typeLabel(t, decisionReport.reportedType)}
              </p>
              <p className="moderation-reason">
                <b>{t('admin.mod.reportReason')}:</b> {decisionReport.reason}
              </p>
              {decisionReport.target?.context ? (
                <p className="moderation-context">{decisionReport.target.context}</p>
              ) : null}
            </div>

            <label className="field-label" htmlFor="decision-action">
              {t('admin.mod.decision')}
            </label>
            <select
              id="decision-action"
              className="field"
              value={decisionAction}
              onChange={(event) => setDecisionAction(event.target.value as ModerationDecision)}
            >
              <option value="DISMISS">{t('admin.mod.decision.DISMISS')}</option>
              <option
                value="HIDE"
                disabled={
                  decisionReport.reportedType !== 'STORY' &&
                  decisionReport.reportedType !== 'COMMENT'
                }
              >
                {t('admin.mod.decision.HIDE')}
              </option>
              <option value="SUSPEND">{t('admin.mod.decision.SUSPEND')}</option>
            </select>

            <label className="field-label" htmlFor="decision-reason">
              {t('admin.mod.reasonLabel')}
            </label>
            <textarea
              id="decision-reason"
              className="field"
              minLength={5}
              maxLength={1000}
              required
              value={decisionReason}
              onChange={(event) => setDecisionReason(event.target.value)}
              placeholder={t('admin.mod.reasonPlaceholder')}
            />

            {decisionError ? (
              <p className="auth-error" role="alert">
                {decisionError}
              </p>
            ) : null}

            <div className="modal-actions">
              <button
                className="ghost"
                type="button"
                onClick={() => setDecisionReport(null)}
                disabled={decisionBusy}
              >
                {t('common.cancel')}
              </button>
              <button className="primary" type="submit" disabled={decisionBusy}>
                {decisionBusy ? t('admin.mod.applying') : t('admin.mod.applyDecision')}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {revertTarget ? (
        <div className="modal-layer" role="presentation">
          <form
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="revert-title"
            onSubmit={(event) => {
              event.preventDefault();
              void submitRevert();
            }}
          >
            <div className="modal-head">
              <div>
                <h2 id="revert-title">{t('moderation.revertDecision')}</h2>
                <p>{actionLabel(t, revertTarget.action)}</p>
              </div>
              <button
                className="close"
                type="button"
                aria-label={t('common.close')}
                onClick={() => setRevertTarget(null)}
              >
                <Icon name="x" />
              </button>
            </div>

            <p className="moderation-context">
              {t('moderation.originalReason')}: {revertTarget.reason}
            </p>

            <label className="field-label" htmlFor="revert-reason">
              {t('admin.mod.revertReasonLabel')}
            </label>
            <textarea
              id="revert-reason"
              className="field"
              minLength={5}
              maxLength={1000}
              required
              value={revertReason}
              onChange={(event) => setRevertReason(event.target.value)}
              placeholder={t('admin.mod.revertReasonPlaceholder')}
            />

            {revertError ? (
              <p className="auth-error" role="alert">
                {revertError}
              </p>
            ) : null}

            <div className="modal-actions">
              <button
                className="ghost"
                type="button"
                onClick={() => setRevertTarget(null)}
                disabled={revertBusy}
              >
                {t('common.cancel')}
              </button>
              <button className="primary" type="submit" disabled={revertBusy}>
                {revertBusy ? t('moderation.reverting') : t('moderation.revertDecision')}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {appealTarget ? (
        <div className="modal-layer" role="presentation">
          <form
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="appeal-title"
            onSubmit={(event) => {
              event.preventDefault();
              void submitAppeal();
            }}
          >
            <div className="modal-head">
              <div>
                <h2 id="appeal-title">
                  {appealTarget.status === 'ACCEPTED'
                    ? t('moderation.acceptAppeal')
                    : t('moderation.rejectAppeal')}
                </h2>
                <p>{appealTarget.appeal.target?.title ?? t('myReports.type.other')}</p>
              </div>
              <button
                className="close"
                type="button"
                aria-label={t('common.close')}
                onClick={() => setAppealTarget(null)}
              >
                <Icon name="x" />
              </button>
            </div>

            <p className="moderation-context">{appealTarget.appeal.message}</p>

            <label className="field-label" htmlFor="appeal-note">
              {t('admin.mod.resolutionNote')}
            </label>
            <textarea
              id="appeal-note"
              className="field"
              maxLength={1000}
              value={appealNote}
              onChange={(event) => setAppealNote(event.target.value)}
              placeholder={t('admin.mod.resolutionPlaceholder')}
            />

            {appealError ? (
              <p className="auth-error" role="alert">
                {appealError}
              </p>
            ) : null}

            <div className="modal-actions">
              <button
                className="ghost"
                type="button"
                onClick={() => setAppealTarget(null)}
                disabled={appealBusy}
              >
                {t('common.cancel')}
              </button>
              <button className="primary" type="submit" disabled={appealBusy}>
                {appealBusy ? t('admin.mod.working') : t('adminStepUp.confirm')}
              </button>
            </div>
          </form>
        </div>
      ) : null}
      <AdminStepUp />
    </WyFrame>
  );
}
