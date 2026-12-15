'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Icon from './Icon';
import StageGlyph from './StageGlyph';
import {
  getEmotionalSummary,
  listEmotionalLogs,
  timezoneOffsetMinutes,
  type EmotionalSummary,
} from '@/lib/emotionalMap';
import { getTree, type TreeView } from '@/lib/tree';
import { useI18n } from '@/components/providers/I18nProvider';

interface RightRailProps {
  summaryHidden: boolean;
  onToggleSummary: () => void;
  onMood: () => void;
  /** v58 solo muestra la tarjeta de recomendación en Inicio. */
  showRecommendation?: boolean;
}

/** Colores y emojis de emociones tal como los define v58 (emotionConfig). */
const EMOTION: Record<string, { emoji: string; color: string; soft: string; key: string }> = {
  Alegría: { emoji: '😄', color: '#F4B942', soft: '#FFF6D9', key: 'alegria' },
  Calma: { emoji: '😌', color: '#42B8A8', soft: '#E2F7F3', key: 'calma' },
  Esperanza: { emoji: '🌱', color: '#62B878', soft: '#E8F6EC', key: 'esperanza' },
  Motivado: { emoji: '💪', color: '#F29A2E', soft: '#FFF0DC', key: 'motivado' },
  // Ya no se ofrece, pero hay registros antiguos con esta emoción.
  Neutral: { emoji: '😐', color: '#8B95A7', soft: '#EEF0F4', key: 'neutral' },
  Tristeza: { emoji: '😔', color: '#5B84C4', soft: '#E7EFFB', key: 'tristeza' },
  Ansiedad: { emoji: '😟', color: '#8B6CCF', soft: '#F0EAFB', key: 'ansiedad' },
  Enojo: { emoji: '😠', color: '#E06A5F', soft: '#FCEAE7', key: 'enojo' },
  Soledad: { emoji: '🫥', color: '#6670A8', soft: '#EAECF5', key: 'soledad' },
  Cansancio: { emoji: '😴', color: '#B08B68', soft: '#F5EEE7', key: 'cansancio' },
};

interface Recommendation {
  icon: string;
  titleKey: string;
  copyKey: string;
  ctaKey: string;
  href?: string;
}

/** Misma lógica que recommendationFor() de v58. */
function recommendationFor(name: string | undefined, intensity: number): Recommendation {
  if (name === 'Ansiedad' || name === 'Enojo')
    return {
      icon: '🌬️',
      titleKey: 'rail.rec.calm.title',
      copyKey: 'rail.rec.calm.copy',
      ctaKey: 'rail.rec.calm.cta',
    };
  if (name === 'Tristeza' || name === 'Soledad' || name === 'Cansancio')
    return {
      icon: '👣',
      titleKey: 'rail.rec.step.title',
      copyKey: 'rail.rec.step.copy',
      ctaKey: 'rail.rec.step.cta',
    };
  if (name === 'Neutral')
    return {
      icon: '🧩',
      titleKey: 'rail.rec.unravel.title',
      copyKey: 'rail.rec.unravel.copy',
      ctaKey: 'rail.rec.unravel.cta',
    };
  if (name === 'Alegría' || name === 'Calma' || name === 'Esperanza' || name === 'Motivado')
    return {
      icon: '✉️',
      titleKey: 'rail.rec.save.title',
      copyKey: 'rail.rec.save.copy',
      ctaKey: 'rail.rec.save.cta',
      href: '/mis-capsulas',
    };
  return intensity >= 7
    ? {
        icon: '🌬️',
        titleKey: 'rail.rec.calm.title',
        copyKey: 'rail.rec.calmHigh.copy',
        ctaKey: 'rail.rec.calm.cta',
      }
    : {
        icon: '🧩',
        titleKey: 'rail.rec.unravel.title',
        copyKey: 'rail.rec.unravelShort.copy',
        ctaKey: 'rail.rec.unravelShort.cta',
      };
}

const pad = (n: number) => String(n).padStart(2, '0');
const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
type Translate = (key: string, vars?: Record<string, string | number>) => string;

/** Etiqueta traducida de una emoción guardada; si es desconocida, su nombre. */
function moodName(t: Translate, name: string) {
  const key = EMOTION[name]?.key;
  return key ? t(`mood.${key}`) : name;
}

const WEEK_LABEL_KEYS = [
  'rail.weekday.mon',
  'rail.weekday.tue',
  'rail.weekday.wed',
  'rail.weekday.thu',
  'rail.weekday.fri',
  'rail.weekday.sat',
  'rail.weekday.sun',
];

/** Semana de lunes a domingo, con las iniciales que muestra v58. */
function currentWeek() {
  const today = new Date();
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7));
  return WEEK_LABEL_KEYS.map((labelKey, i) => ({
    key: isoDay(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i)),
    labelKey,
  }));
}

export default function RightRail({
  summaryHidden,
  onToggleSummary,
  onMood,
  showRecommendation = false,
}: RightRailProps) {
  const router = useRouter();
  const { t } = useI18n();
  const [summary, setSummary] = useState<EmotionalSummary | null>(null);
  const [lastMood, setLastMood] = useState<{ name: string; value: number } | null>(null);
  const [tree, setTree] = useState<TreeView | null>(null);

  useEffect(() => {
    let active = true;

    const load = async () => {
      const [summaryResult, latestResult, treeResult] = await Promise.allSettled([
        getEmotionalSummary({ days: 7, tzOffsetMinutes: timezoneOffsetMinutes() }),
        listEmotionalLogs({ limit: 1 }),
        getTree(),
      ]);

      if (!active) return;

      if (summaryResult.status === 'fulfilled' && summaryResult.value.status === 'ok') {
        setSummary(summaryResult.value.data);
      }

      if (latestResult.status === 'fulfilled' && latestResult.value.status === 'ok') {
        const latest = latestResult.value.data.items[0];
        if (latest) setLastMood({ name: latest.emotion.name, value: latest.intensity });
      }

      if (treeResult.status === 'fulfilled') {
        setTree(treeResult.value);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, []);

  const byDay = new Map((summary?.days ?? []).map((day) => [day.date.slice(0, 10), day]));
  const weekly = currentWeek().map(({ key, labelKey }) => {
    const day = byDay.get(key);
    const value = day?.entries ? Math.round(day.averageIntensity ?? 0) : 0;
    const name = day?.emotion?.name ?? '';
    return {
      key,
      label: t(labelKey),
      value,
      color: value ? EMOTION[name]?.color ?? day?.emotion?.colorHex ?? 'var(--bar-empty)' : 'var(--bar-empty)',
      title: value ? `${moodName(t, name)} ${value}/10` : t('rail.noRecordDay'),
    };
  });

  const topName = summary?.emotions[0]?.name ?? 'Esperanza';
  const recommendation = recommendationFor(lastMood?.name, lastMood?.value ?? 5);
  const recColors = EMOTION[lastMood?.name ?? ''] ?? EMOTION.Esperanza;
  const nextDrops = tree?.stage.nextDrops ?? null;
  const treeCopy =
    tree && nextDrops !== null
      ? t('rail.treeCopy', {
          total: tree.totalDrops,
          next: nextDrops,
          stage: tree.stage.nextLabel ?? t('rail.keepGrowing'),
        })
      : t('rail.noRecords');

  return (
    <>
      <div className="right-card card">
        <div className="summary-title">
          <h3>{t('rail.week')}</h3>
          <button
            className="summary-toggle"
            type="button"
            onClick={onToggleSummary}
            aria-label={summaryHidden ? t('rail.showSummary') : t('rail.hideSummary')}
          >
            <Icon name={summaryHidden ? 'eye' : 'lock'} />
          </button>
        </div>

        {summaryHidden ? (
          <div className="summary-hidden">
            <span>
              <Icon name="lock" />
            </span>
            <p>{t('rail.hidden')}</p>
            <button className="text-link" type="button" onClick={onToggleSummary}>
              {t('rail.show')}
            </button>
          </div>
        ) : (
          <>
            <div className="weekly-mini emotion-bars">
              {weekly.map((day) => (
                <span
                  key={day.key}
                  style={{ height: day.value ? `${day.value * 8}%` : '4px', ['--bar' as string]: day.color }}
                  data-day={day.label}
                  title={day.title}
                />
              ))}
            </div>
            <div className="mini-summary">
              {summary && summary.totalEntries > 0 ? (
                <>
                  <b>
                    {t('rail.topEmotion', {
                      emotion: `${moodName(t, topName)} ${EMOTION[topName]?.emoji ?? '🌱'}`,
                    })}
                  </b>
                  <br />
                  {t('rail.recordsWeek', { count: summary.totalEntries })}
                </>
              ) : (
                t('rail.noRecords')
              )}
            </div>
            <div className="private-line">
              <Icon name="lock" /> {t('rail.onlyYou')}
            </div>
            <button className="text-link" type="button" onClick={onMood}>
              {t('rail.myEmotions')}
            </button>
          </>
        )}
      </div>

      {showRecommendation ? (
        <section
          className="recommended-card compact card"
          style={{ ['--rec' as string]: recColors.color, ['--rec-soft' as string]: recColors.soft }}
        >
          <div className="recommended-icon" aria-hidden="true">
            {recommendation.icon}
          </div>
          <div className="recommended-copy">
            <span className="micro-label">
              {lastMood ? t('rail.recommendedLast') : t('rail.recommendedToday')}
            </span>
            <h3>{t(recommendation.titleKey)}</h3>
            <p>{t(recommendation.copyKey)}</p>
            {lastMood ? (
              <small>
                {EMOTION[lastMood.name]?.emoji ?? '🌱'} {moodName(t, lastMood.name)} · {lastMood.value}/10
              </small>
            ) : null}
          </div>
          <button
            className="secondary"
            type="button"
            onClick={() => (recommendation.href ? router.push(recommendation.href) : onMood())}
          >
            {t(recommendation.ctaKey)}
          </button>
        </section>
      ) : null}

      <div className="right-card card tree-mini">
        <div className="summary-title">
          <h3>{t('rail.tree')}</h3>
          <button className="guide-btn" type="button" onClick={() => router.push('/mi-arbol')}>
            <Icon name="help" />
            <span>{t('rail.guide')}</span>
          </button>
        </div>
        <div className="tree-mini-row">
          <span className="mini-tree">
            <StageGlyph stage={tree?.stage.index ?? 0} />
          </span>
          <div className="tree-mini-copy">
            <b>{tree?.stage.label ?? t('rail.stageSeed')}</b>
            <small>{treeCopy}</small>
          </div>
        </div>
        <button className="secondary" type="button" onClick={() => router.push('/mi-arbol')}>
          {t('rail.grow')}
        </button>
      </div>

      <div className="right-card card prompt-card">
        <span className="micro-label">{t('rail.promptKicker')}</span>
        <h3>{t('rail.promptTitle')}</h3>
        <p>{t('rail.promptCopy')}</p>
        <button className="secondary" type="button" onClick={() => router.push('/mis-relatos?compose=1')}>
          {t('rail.promptCta')}
        </button>
      </div>
    </>
  );
}
