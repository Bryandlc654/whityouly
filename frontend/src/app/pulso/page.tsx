'use client';

import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { useRouter } from 'next/navigation';
import { API_URL } from '@/lib/api';
import { ensureAccessToken, authFetch, logout as endSession, tokenStorage } from '@/lib/auth';
import type { CharacterSummary } from '@/components/feed/types';
import WyFrame, { type WyRoute } from '@/components/wy/Shell';
import RightRail from '@/components/wy/RightRail';
import Icon from '@/components/wy/Icon';
import { Sheet, type SheetRow } from '@/components/wy/Overlays';
import { useI18n } from '@/components/providers/I18nProvider';
import { localeFor } from '@/lib/i18n/format';
import { getCommunityPulse, type CommunityPulse, type PulseEmotion } from '@/lib/community';

const RANGES: { id: number }[] = [{ id: 7 }, { id: 14 }, { id: 30 }];

const WEEKDAY_KEYS: Record<string, string> = {
  mon: 'pulse.weekday.mon',
  tue: 'pulse.weekday.tue',
  wed: 'pulse.weekday.wed',
  thu: 'pulse.weekday.thu',
  fri: 'pulse.weekday.fri',
  sat: 'pulse.weekday.sat',
  sun: 'pulse.weekday.sun',
};

const DAYPART_KEYS: Record<string, string> = {
  madrugada: 'pulse.daypart.madrugada',
  manana: 'pulse.daypart.manana',
  tarde: 'pulse.daypart.tarde',
  noche: 'pulse.daypart.noche',
};

type Translate = (key: string, vars?: Record<string, string | number>) => string;

/** Emociones canónicas (se guardan en español) y su clave visible. */
const MOOD_KEYS: Record<string, string> = {
  'Alegría': 'mood.alegria',
  Calma: 'mood.calma',
  Esperanza: 'mood.esperanza',
  Motivado: 'mood.motivado',
  Tristeza: 'mood.tristeza',
  Ansiedad: 'mood.ansiedad',
  Enojo: 'mood.enojo',
  Soledad: 'mood.soledad',
  Cansancio: 'mood.cansancio',
  Neutral: 'mood.neutral',
};

function moodLabel(t: Translate, name: string): string {
  const key = MOOD_KEYS[name];
  return key ? t(key) : name;
}

function initialsOf(name?: string | null) {
  if (!name) return '?';
  return name.trim().slice(0, 2).toUpperCase();
}

function shortDay(value: string, locale: string): string {
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale, { day: 'numeric' }).format(date);
}

function emotionColor(emotion: PulseEmotion | null | undefined): string {
  return emotion?.colorHex ?? 'var(--purple)';
}

export default function PulsoPage() {
  const router = useRouter();
  const { t, language } = useI18n();
  const locale = localeFor(language);
  const [character, setCharacter] = useState<CharacterSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [pulse, setPulse] = useState<CommunityPulse | null>(null);
  const [error, setError] = useState('');
  const [range, setRange] = useState<number>(7);

  const [sheet, setSheet] = useState<{ title: string; rows: SheetRow[] } | null>(null);
  const [toast, setToast] = useState('');

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast((current) => (current === message ? '' : current)), 2400);
  }, []);

  const loadPulse = useCallback(async (days: number) => {
    setError('');
    const result = await getCommunityPulse({
      days,
      tzOffsetMinutes: new Date().getTimezoneOffset(),
    }).then(
      (data) => ({ status: 'ok' as const, data }),
      (err: unknown) => ({
        status: 'error' as const,
        message: err instanceof Error ? err.message : t('pulse.loadError'),
      }),
    );

    if (result.status === 'ok') {
      setPulse(result.data);
      return;
    }
    setError(result.message);
  }, [t]);

  useEffect(() => {
    const verify = async () => {
      if (!(await ensureAccessToken())) {
        router.replace('/login');
        return;
      }
      try {
        const res = await authFetch(`${API_URL}/characters/me`);
        if (res.status === 401) {
          tokenStorage.clear();
          router.replace('/login');
          return;
        }
        if (res.ok) setCharacter(await res.json());
      } catch {
        /* el pulso se intentará cargar igualmente */
      } finally {
        setLoading(false);
      }
    };
    void verify();
  }, [router]);

  useEffect(() => {
    if (!loading) void loadPulse(range);
  }, [loading, range, loadPulse]);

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
        { label: t('accountMenu.editProfile'), icon: 'edit', onClick: () => router.push('/perfil/editar') },
        { label: t('accountMenu.myReports'), icon: 'flag', onClick: () => router.push('/mis-reportes') },
        { label: t('accountMenu.helpSupport'), icon: 'mail', onClick: () => router.push('/soporte') },
        { label: t('nav.settings'), icon: 'settings', onClick: () => router.push('/cuenta/configuracion') },
        { label: t('nav.logout'), icon: 'user', danger: true, onClick: () => void logout() },
      ],
    });
  };

  const navigate = (route: WyRoute) => {
    switch (route) {
      case 'home':
        router.push('/feed');
        break;
      case 'following':
        router.push('/siguiendo');
        break;
      case 'profile':
        router.push('/cuenta');
        break;
      case 'my-stories':
        router.push('/mis-relatos');
        break;
      case 'explore':
        router.push('/explorar');
        break;
      case 'mood':
        router.push('/mi-diario');
        break;
      case 'pulso':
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

  const suppressed = pulse?.privacy.suppressed ?? false;
  const maxEntries = pulse ? Math.max(1, ...pulse.days.map((day) => day.entries)) : 1;
  const topEmotionCount = pulse?.emotions[0]?.count ?? 1;

  return (
    <WyFrame
      characterInitials={initialsOf(character?.name)}
      avatarUrl={character?.avatarUrl}
      activeRoute="pulso"
      className="feed-home"
      onNavigate={navigate}
      onOpenAccount={openAccount}
      toast={toast}
      sheet={sheet ? <Sheet title={sheet.title} rows={sheet.rows} onClose={() => setSheet(null)} /> : null}
      rightRail={
        <RightRail
          summaryHidden={false}
          onToggleSummary={() => notify(t('pulse.toast.anonymous'))}
          onMood={() => router.push('/mi-estado')}
        />
      }
    >
      <section className="screen">
        <div className="card mood-hero">
          <div>
            <h1>{t('pulse.title')}</h1>
            <p>{loading ? t('pulse.loading') : t('pulse.heroCopy')}</p>
          </div>
          <span className="privacy-badge">
            <Icon name="lock" /> {t('pulse.anonymous')}
          </span>
        </div>

        <div className="card chart-card">
          <div className="chart-head">
            <div>
              <h2>{t('pulse.chart.title')}</h2>
              <p>
                {pulse
                  ? t('pulse.chart.participants', {
                      count: pulse.privacy.participants,
                      days: pulse.range.days,
                    })
                  : t('pulse.chart.copy')}
              </p>
            </div>
            <div className="segmented" role="tablist" aria-label={t('pulse.rangeAria')}>
              {RANGES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={range === item.id ? 'active' : undefined}
                  aria-current={range === item.id ? 'true' : undefined}
                  onClick={() => setRange(item.id)}
                >
                  {t('pulse.range.days', { count: item.id })}
                </button>
              ))}
            </div>
          </div>

          {error ? (
            <div className="auth-error" role="alert" style={{ marginTop: 12 }}>
              {error}
              <button
                className="text-link"
                type="button"
                onClick={() => void loadPulse(range)}
                style={{ marginLeft: 8 }}
              >
                {t('common.retry')}
              </button>
            </div>
          ) : null}

          {loading && !pulse ? (
            <p className="muted small" style={{ marginTop: 16 }}>
              {t('pulse.loading')}
            </p>
          ) : null}

          {!loading && pulse && suppressed ? (
            <div className="insight" style={{ marginTop: 16 }}>
              <b>{t('pulse.insufficient.title')}</b> {t('pulse.insufficient.copyBefore')}
              <b>{pulse.privacy.minUsers}</b>
              {t('pulse.insufficient.copyAfter')}
            </div>
          ) : null}

          {!loading && pulse && !suppressed ? (
            <>
              <div className="rank" aria-label={t('pulse.rankAria')}>
                {pulse.emotions.slice(0, 6).map((emotion) => {
                  const width = Math.round((emotion.count / topEmotionCount) * 100);
                  const color = emotionColor(emotion);
                  return (
                    <div className="rank-row" key={emotion.name}>
                      <span className="rank-name">
                        <i style={{ background: color }} />
                        {moodLabel(t, emotion.name)}
                      </span>
                      <span className="rank-bar">
                        <b style={{ width: `${width}%`, background: color }} />
                      </span>
                      <span className="rank-value">
                        {t('pulse.participantsShort', { count: emotion.participants })} ·{' '}
                        {Math.round(emotion.share * 100)}%
                      </span>
                    </div>
                  );
                })}
              </div>

              {pulse.dominantEmotion ? (
                <div className="insight">
                  <b>{moodLabel(t, pulse.dominantEmotion.name)}</b>
                  {t('pulse.dominantSuffix')}
                  {pulse.averageIntensity !== null ? (
                    <>
                      {t('pulse.dominantIntensity')}
                      <b>{pulse.averageIntensity.toFixed(2)}/5</b>
                    </>
                  ) : null}
                  {t('pulse.dominantEnd')}
                </div>
              ) : null}
            </>
          ) : null}
        </div>

        {!loading && pulse && !suppressed && pulse.days.length > 0 ? (
          <div className="card chart-card">
            <div className="chart-head">
              <div>
                <h2>{t('pulse.daily.title')}</h2>
                <p>{t('pulse.daily.copy')}</p>
              </div>
            </div>

            <div className="bar-chart">
              {pulse.days.map((day) => (
                <div
                  className="bar-col"
                  key={day.date}
                  title={
                    day.suppressed
                      ? t('pulse.insufficientData')
                      : day.entries === 1
                        ? t('pulse.entries.one')
                        : t('pulse.entries.many', { count: day.entries })
                  }
                >
                  <i
                    style={
                      {
                        '--h': `${day.suppressed ? 4 : Math.max(6, (day.entries / maxEntries) * 100)}%`,
                        background: day.suppressed
                          ? '#d9d6e6'
                          : `linear-gradient(${emotionColor(day.emotion)}, ${emotionColor(day.emotion)}cc)`,
                      } as CSSProperties
                    }
                  />
                  <small>{shortDay(day.date, locale)}</small>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {!loading && pulse && !suppressed ? (
          <div className="card chart-card">
            <div className="chart-head">
              <div>
                <h2>{t('pulse.moments.title')}</h2>
                <p>{t('pulse.moments.copy')}</p>
              </div>
            </div>

            <div className="moment-grid">
              {pulse.weekdays.map((bucket) => (
                <div
                  className="moment-col"
                  key={bucket.key}
                  title={
                    bucket.suppressed
                      ? t('pulse.insufficientData')
                      : bucket.entries === 1
                        ? t('pulse.entries.one')
                        : t('pulse.entries.many', { count: bucket.entries })
                  }
                >
                  <i
                    style={
                      {
                        '--h': `${bucket.suppressed ? 4 : Math.max(6, (bucket.entries / maxEntries) * 100)}%`,
                        background: bucket.suppressed
                          ? '#d9d6e6'
                          : `linear-gradient(${emotionColor(bucket.topEmotion)}, ${emotionColor(bucket.topEmotion)}cc)`,
                      } as CSSProperties
                    }
                  />
                  <small>
                    {WEEKDAY_KEYS[bucket.key] ? t(WEEKDAY_KEYS[bucket.key]) : bucket.key}
                  </small>
                </div>
              ))}
            </div>

            <div className="rank" aria-label={t('pulse.daypartsAria')}>
              {pulse.dayparts.map((bucket) => (
                <div className="rank-row" key={bucket.key}>
                  <span className="rank-name">
                    {DAYPART_KEYS[bucket.key] ? t(DAYPART_KEYS[bucket.key]) : bucket.key}
                  </span>
                  <span className="rank-bar">
                    <b
                      style={{
                        width: `${bucket.suppressed ? 0 : Math.round((bucket.entries / maxEntries) * 100)}%`,
                        background: emotionColor(bucket.topEmotion),
                      }}
                    />
                  </span>
                  <span className="rank-value">
                    {bucket.suppressed
                      ? '—'
                      : bucket.topEmotion
                        ? moodLabel(t, bucket.topEmotion.name)
                        : t('pulse.noData')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {!loading && pulse ? (
          <div className="card chart-card">
            <div className="chart-head">
              <div>
                <h2>{t('pulse.privacy.title')}</h2>
                <p>{t('pulse.privacy.copy')}</p>
              </div>
            </div>
            <div className="insight">
              {pulse.privacy.note ||
                t('pulse.privacy.fallback', { min: pulse.privacy.minUsers })}
            </div>
          </div>
        ) : null}
      </section>
    </WyFrame>
  );
}
