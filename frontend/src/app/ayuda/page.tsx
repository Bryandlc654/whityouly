'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Icon from '@/components/wy/Icon';
import ProfileShell from '@/components/wy/ProfileShell';
import { createGeneralReport } from '@/lib/reports';
import { REPORT_REASONS } from '@/lib/moderation';
import { useI18n } from '@/components/providers/I18nProvider';

const REASON_KEYS: Record<(typeof REPORT_REASONS)[number], string> = {
  SPAM: 'help.reason.SPAM',
  HARASSMENT: 'help.reason.HARASSMENT',
  OFFENSIVE: 'help.reason.OFFENSIVE',
  SEXUAL: 'help.reason.SEXUAL',
  THREATS: 'help.reason.THREATS',
  IMPERSONATION: 'help.reason.IMPERSONATION',
  ILLEGAL: 'help.reason.ILLEGAL',
  OTHER: 'help.reason.OTHER',
};

export default function HelpPage() {
  const router = useRouter();
  const { t } = useI18n();
  const [reportOpen, setReportOpen] = useState(false);
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState('');
  const [reportDone, setReportDone] = useState(false);

  return (
    <ProfileShell>
      <section className="screen help-v58">
        <section className="card help-hero">
          <h1>{t('nav.help')}</h1>
          <p>{t('help.subtitle')}</p>
        </section>

        <section className="card urgent">
          <h2>{t('help.urgent.title')}</h2>
          <p>{t('help.urgent.copy')}</p>
          <button className="secondary" type="button" onClick={() => router.push('/ayuda/recursos')}>
            {t('help.urgent.cta')}
          </button>
        </section>

        <div className="help-grid">
          <article className="card help-card">
            <span><Icon name="flag" /></span>
            <h3>{t('help.card.report.title')}</h3>
            <p>{t('help.card.report.copy')}</p>
            <button className="text-link" type="button" onClick={() => { setReportDone(false); setReportError('' ); setReportOpen(true); }}>
              {t('help.card.report.cta')}
            </button>
          </article>

          <article className="card help-card">
            <span><Icon name="shield" /></span>
            <h3>{t('help.card.safety.title')}</h3>
            <p>{t('help.card.safety.copy')}</p>
            <button className="text-link" type="button" onClick={() => router.push('/ayuda/normas')}>
              {t('help.card.safety.cta')}
            </button>
          </article>

          <article className="card help-card">
            <span><Icon name="lock" /></span>
            <h3>{t('help.card.privacy.title')}</h3>
            <p>{t('help.card.privacy.copy')}</p>
            <button className="text-link" type="button" onClick={() => router.push('/ayuda/privacidad')}>
              {t('help.card.privacy.cta')}
            </button>
          </article>

          <article className="card help-card">
            <span><Icon name="mail" /></span>
            <h3>{t('help.card.support.title')}</h3>
            <p>{t('help.card.support.copy')}</p>
            <button className="text-link" type="button" onClick={() => router.push('/soporte')}>
              {t('help.card.support.cta')}
            </button>
          </article>
        </div>

        <div className="help-list card">
          <button className="settings-row" type="button" onClick={() => router.push('/ayuda/normas')}>
            <span><Icon name="book" /></span>
            <span>
              <b>{t('help.list.norms')}</b>
              <small>{t('help.list.normsCopy')}</small>
            </span>
            <span><Icon name="chevron" /></span>
          </button>
          <button className="settings-row" type="button" onClick={() => router.push('/cuenta/configuracion')}>
            <span><Icon name="lock" /></span>
            <span>
              <b>{t('help.list.privacy')}</b>
              <small>{t('help.list.privacyCopy')}</small>
            </span>
            <span><Icon name="chevron" /></span>
          </button>
        </div>

        {reportOpen ? (
          <div
            className="modal-layer"
            role="presentation"
            onClick={() => {
              if (!reportBusy) setReportOpen(false);
            }}
          >
            <div
              className="modal report-help-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="reportHelpTitle"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="modal-head">
                <div>
                  <span className="micro-label">{t('help.report.kicker')}</span>
                  <h2 id="reportHelpTitle">{reportDone ? t('help.report.sentTitle') : t('help.report.title')}</h2>
                  <p>
                    {reportDone
                      ? t('help.report.sentCopy')
                      : t('help.report.copy')}
                  </p>
                </div>
                <button
                  className="close"
                  type="button"
                  onClick={() => setReportOpen(false)}
                  aria-label={t('common.close')}
                  disabled={reportBusy}
                >
                  <Icon name="x" />
                </button>
              </div>

              {reportError ? (
                <p className="auth-error" role="alert">
                  {reportError}
                </p>
              ) : null}

              {reportDone ? (
                <div className="report-done-block">
                  <span className="pop-check">
                    <Icon name="check" />
                  </span>
                  <div className="modal-actions">
                    <button className="ghost" type="button" onClick={() => setReportOpen(false)}>
                      {t('common.close')}
                    </button>
                    <button
                      className="primary"
                      type="button"
                      onClick={() => router.push('/mis-reportes')}
                    >
                      {t('help.report.followUp')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="report-reason-list">
                  {REPORT_REASONS.map((reason) => (
                    <button
                      key={reason}
                      type="button"
                      disabled={reportBusy}
                      onClick={() => {
                        setReportBusy(true);
                        setReportError('');
                        void createGeneralReport(reason).then((result) => {
                          setReportBusy(false);
                          if (result.status !== 'ok') {
                            setReportError(result.message);
                            return;
                          }
                          setReportDone(true);
                        });
                      }}
                    >
                      <Icon name={reason === 'THREATS' || reason === 'HARASSMENT' ? 'shield' : 'flag'} />
                      <span>
                        <b>{t(REASON_KEYS[reason])}</b>
                        <small>{t('help.report.sendReason')}</small>
                      </span>
                      <Icon name="chevron" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}

      </section>
    </ProfileShell>
  );
}
