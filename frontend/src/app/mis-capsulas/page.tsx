'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { API_URL } from '@/lib/api';
import { ensureAccessToken, authFetch, logout as endSession, tokenStorage } from '@/lib/auth';
import type { CharacterSummary } from '@/components/feed/types';
import Icon from '@/components/wy/Icon';
import MiEspacioNav from '@/components/wy/MiEspacioNav';
import Guide58Modal from '@/components/wy/Guide58Modal';
import RightRail from '@/components/wy/RightRail';
import GuestPreview from '@/components/wy/GuestPreview';
import WyFrame, { type WyRoute } from '@/components/wy/Shell';
import { Sheet, type SheetRow } from '@/components/wy/Overlays';
import { MOODS, MOOD_EMOJI } from '@/components/wy/MoodModal';
import { useI18n } from '@/components/providers/I18nProvider';
import { localeFor } from '@/lib/i18n/format';
import type { Language } from '@/lib/i18n/messages';
import { createCapsule, deleteCapsule, listCapsules, updateCapsule, type Capsule } from '@/lib/capsules';
import PageSkeleton, { SkeletonList } from '@/components/wy/PageSkeleton';

const DATE_OPTIONS = [
  { value: '7', labelKey: 'capsules.period.7' },
  { value: '30', labelKey: 'capsules.period.30' },
  { value: '90', labelKey: 'capsules.period.90' },
  { value: '365', labelKey: 'capsules.period.365' },
  { value: 'custom', labelKey: 'capsules.period.custom' },
];

type Translate = (key: string, vars?: Record<string, string | number>) => string;

const MOOD_KEY_BY_NAME: Record<string, string> = MOODS.reduce(
  (map, item) => ({ ...map, [item.name]: item.key }),
  { Neutral: 'neutral' } as Record<string, string>,
);

function moodLabel(t: Translate, name: string) {
  const key = MOOD_KEY_BY_NAME[name];
  return key ? t(`mood.${key}`) : name;
}

function initialsOf(name?: string | null) {
  if (!name) return '?';
  return name.trim().slice(0, 2).toUpperCase();
}

function dateOnly(value: Date) {
  return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(value);
}

function dateLabel(value: string, language: Language) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(localeFor(language), { day: 'numeric', month: 'long', year: 'numeric' }).format(
    date,
  );
}

function openDateFromChoice(choice: string, custom: string): Date | null {
  if (choice === 'custom') {
    if (!custom) return null;
    const date = new Date(`${custom}T12:00:00`);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const days = Number(choice);
  if (!Number.isFinite(days)) return null;
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(12, 0, 0, 0);
  return date;
}

function remainingLabel(capsule: Capsule, t: Translate, language: Language) {
  const open = new Date(capsule.openAt);
  if (Number.isNaN(open.getTime()) || open.getTime() <= Date.now()) {
    return t('capsules.openedOn', { date: dateLabel(capsule.openAt, language) });
  }
  const days = Math.floor((open.getTime() - Date.now()) / 86_400_000);
  if (days <= 0) return t('capsules.opensToday');
  if (days === 1) return t('capsules.opensTomorrow');
  return t('capsules.opensInDays', { count: days });
}

export default function CapsulesPage() {
  const router = useRouter();
  const { t, language } = useI18n();
  const [character, setCharacter] = useState<CharacterSummary | null>(null);
  const [capsules, setCapsules] = useState<Capsule[]>([]);
  const [loading, setLoading] = useState(true);
  const [guest, setGuest] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [listLoading, setListLoading] = useState(true);
  const [error, setError] = useState('');

  const [content, setContent] = useState('');
  const [mood, setMood] = useState('Esperanza');
  const [dateChoice, setDateChoice] = useState('30');
  const [customDate, setCustomDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [revealed, setRevealed] = useState<Set<string>>(new Set());

  const [editing, setEditing] = useState<Capsule | null>(null);
  const [editContent, setEditContent] = useState('');
  const [editMood, setEditMood] = useState('Esperanza');
  const [editDate, setEditDate] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState('');

  const [sheet, setSheet] = useState<{ title: string; rows: SheetRow[] } | null>(null);
  const [toast, setToast] = useState('');
  const [summaryHidden, setSummaryHidden] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2400);
  }, []);

  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  const load = useCallback(async () => {
    setListLoading(true);
    setError('');
    const result = await listCapsules();
    setListLoading(false);
    if (result.status === 'ok') setCapsules(result.data.items);
    else {
      setCapsules([]);
      setError(result.message);
    }
  }, []);

  useEffect(() => {
    const verify = async () => {
      if (!(await ensureAccessToken())) {
        setGuest(true);
        setLoading(false);
        return;
      }
      try {
        const res = await authFetch(`${API_URL}/characters/me`);
        if (res.status === 401) {
          tokenStorage.clear();
          setGuest(true);
          return;
        }
        if (res.status === 404) {
          router.replace('/onboarding');
          return;
        }
        if (res.ok) setCharacter(await res.json());
      } catch (err) {
        console.error('Error verificando sesión', err);
      } finally {
        setLoading(false);
      }
    };
    void verify();
  }, [router]);

  useEffect(() => {
    if (!loading && !guest) void load();
  }, [loading, guest, load]);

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
        { label: t('nav.myStories'), icon: 'book', onClick: () => router.push('/mis-relatos') },
        { label: t('nav.myProfile'), icon: 'user', onClick: () => router.push('/cuenta') },
        { label: t('accountMenu.myReports'), icon: 'flag', onClick: () => router.push('/mis-reportes') },
        { label: t('accountMenu.helpSupport'), icon: 'mail', onClick: () => router.push('/soporte') },
        {
          label: t('nav.settings'),
          icon: 'settings',
          onClick: () => router.push('/cuenta/configuracion'),
        },
        { label: t('nav.logout'), icon: 'user', danger: true, onClick: () => void logout() },
      ],
    });
  };

  const navigate = (route: WyRoute) => {
    switch (route) {
      case 'home':
        router.push('/feed');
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
      case 'my-stories':
        router.push('/mis-relatos');
        break;
      case 'following':
        router.push('/siguiendo');
        break;
      case 'explore':
        router.push('/explorar');
        break;
      case 'profile':
        router.push('/cuenta');
        break;
      case 'notifications':
        router.push('/notificaciones');
        break;
      case 'help':
        router.push('/ayuda');
        break;
      default:
        notify(t('common.comingSoon'));
    }
  };

  const save = async () => {
    const text = content.trim();
    if (!text) {
      setFormError(t('capsules.error.empty'));
      return;
    }

    const openDate = openDateFromChoice(dateChoice, customDate);
    if (!openDate || openDate.getTime() <= Date.now()) {
      setFormError(t('capsules.error.futureDate'));
      return;
    }

    setSaving(true);
    setFormError('');
    const result = await createCapsule({ content: text, mood, openAt: openDate.toISOString() });
    setSaving(false);

    if (result.status !== 'ok') {
      setFormError(result.message);
      return;
    }

    setContent('');
    setDateChoice('30');
    setCustomDate('');
    notify(t('capsules.toast.saved'));
    await load();
  };

  const openManage = (capsule: Capsule) => {
    setEditing(capsule);
    // Una cápsula sellada llega sin contenido: no se rellena el editor para no
    // sobrescribir el mensaje original al guardar.
    setEditContent(capsule.isOpen ? capsule.content : '');
    setEditMood(capsule.mood ?? 'Esperanza');
    setEditDate(dateOnly(new Date(capsule.openAt)));
    setEditError('');
  };

  const saveEdit = async () => {
    if (!editing) return;
    const sealed = !editing.isOpen;
    const text = editContent.trim();
    if (!sealed && !text) {
      setEditError(t('capsules.error.empty'));
      return;
    }

    const date = editDate ? new Date(`${editDate}T12:00:00`) : null;
    const originalDate = dateOnly(new Date(editing.openAt));
    const dateChanged = Boolean(editDate && editDate !== originalDate);
    if (dateChanged && date && date.getTime() <= Date.now()) {
      setEditError(t('capsules.error.futureDate'));
      return;
    }

    setEditSaving(true);
    setEditError('');
    const result = await updateCapsule(editing.id, {
      // El mensaje sellado no se envía: la API no lo devuelve y reenviarlo vacío
      // lo borraría.
      ...(sealed ? {} : { content: text }),
      mood: editMood,
      ...(dateChanged && date ? { openAt: date.toISOString() } : {}),
    });
    setEditSaving(false);

    if (result.status !== 'ok') {
      setEditError(result.message);
      return;
    }

    setEditing(null);
    notify(t('capsules.toast.updated'));
    await load();
  };

  const confirmDelete = (capsule: Capsule) => {
    setEditing(null);
    setSheet({
      title: t('capsules.delete.title'),
      rows: [
        { label: t('capsules.delete.keep'), icon: 'shield', onClick: () => setSheet(null) },
        {
          label: t('capsules.delete.confirm'),
          icon: 'trash',
          danger: true,
          onClick: async () => {
            const result = await deleteCapsule(capsule.id);
            if (result.status !== 'ok') {
              notify(result.message);
              return;
            }
            setCapsules((prev) => prev.filter((item) => item.id !== capsule.id));
            notify(t('capsules.toast.deleted'));
          },
        },
      ],
    });
  };

  if (loading) {
    return (
      <PageSkeleton variant="form" />
    );
  }

  if (guest) {
    return (
      <GuestPreview
        activeRoute="mood"
        title={t('guestPreview.capsules.title')}
        copy={t('guestPreview.capsules.copy')}
        muted={t('guestPreview.capsules.muted')}
        top={<MiEspacioNav active="capsules" />}
        returnTo="/mis-capsulas"
      />
    );
  }

  return (
    <WyFrame
      characterInitials={initialsOf(character?.name)}
      avatarUrl={character?.avatarUrl}
      activeRoute="tree"
      className="feed-home"
      onNavigate={navigate}
      onOpenAccount={openAccount}
      toast={toast}
      overlay={
        editing ? (
          <div className="modal capsule-manage-modal" role="dialog" aria-modal="true" aria-label={t('capsules.manage.aria')}>
            <div className="modal-head">
              <div>
                <h2>{t('capsules.manage.title')}</h2>
                <p>{editing.isOpen ? t('capsules.manage.openCopy') : t('capsules.manage.sealedCopy')}</p>
              </div>
              <button className="close" type="button" onClick={() => setEditing(null)} aria-label={t('common.close')}>
                <Icon name="x" />
              </button>
            </div>

            <label className="field-label">
              {t('capsules.manage.message')}
              {editing.isOpen ? (
                <textarea
                  className="field"
                  value={editContent}
                  maxLength={5000}
                  onChange={(event) => setEditContent(event.target.value)}
                />
              ) : (
                <p className="micro-label">{t('capsules.manage.sealedNote')}</p>
              )}
            </label>

            <div className="capsule-options">
              <div>
                <label className="field-label" htmlFor="capsuleEditMood">
                  {t('capsules.manage.mood')}
                </label>
                <select
                  id="capsuleEditMood"
                  value={editMood}
                  onChange={(event) => setEditMood(event.target.value)}
                >
                  {MOODS.map((item) => (
                    <option key={item.name} value={item.name}>
                      {item.emoji} {t(`mood.${item.key}`)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="field-label" htmlFor="capsuleEditDate">
                  {t('capsules.manage.openDate')}
                </label>
                <input
                  id="capsuleEditDate"
                  type="date"
                  value={editDate}
                  min={dateOnly(new Date(Date.now() + 86_400_000))}
                  onChange={(event) => setEditDate(event.target.value)}
                />
              </div>
            </div>

            {editError ? (
              <p className="auth-error" role="alert">
                {editError}
              </p>
            ) : null}

            <div className="modal-actions capsule-manage-actions">
              <button className="ghost danger" type="button" onClick={() => confirmDelete(editing)}>
                {t('capsules.manage.delete')}
              </button>
              <button className="primary" type="button" onClick={() => void saveEdit()} disabled={editSaving}>
                {editSaving ? t('capsules.saving') : t('common.saveChanges')}
              </button>
            </div>
          </div>
        ) : null
      }
      sheet={sheet ? <Sheet title={sheet.title} rows={sheet.rows} onClose={() => setSheet(null)} /> : null}
      rightRail={
        <RightRail
          summaryHidden={summaryHidden}
          onToggleSummary={() => setSummaryHidden((value) => !value)}
          onMood={() => router.push('/mi-estado')}
        />
      }
    >
      <section className="screen capsules-page">
        <MiEspacioNav active="capsules" />
        <section className="capsule-hero card space-description">
          <div>
            <span className="micro-label">{t('capsules.badge')}</span>
            <h1>{t('capsules.title')}</h1>
            <div className="purpose-copy capsule-description49">
              <b>{t('capsules.purposeTitle')}</b>
              <span>{t('capsules.purposeCopy')}</span>
            </div>
          </div>
          <button
            className="guide-btn"
            type="button"
            onClick={() => setGuideOpen(true)}
            aria-label={t('capsules.guideAria')}
          >
            <Icon name="help" />
            <span>{t('capsules.guide')}</span>
          </button>
        </section>

        <p className="capsule-local49">{t('capsules.localNote')}</p>

        <section className="card capsule-editor">
          <label htmlFor="capsuleText">{t('capsules.editor.label')}</label>
          <textarea
            id="capsuleText"
            value={content}
            maxLength={5000}
            placeholder={t('capsules.editor.placeholder')}
            onChange={(event) => setContent(event.target.value)}
          />

          <div className="capsule-options">
            <div>
              <label htmlFor="capsuleDate">{t('capsules.editor.openIn')}</label>
              <select id="capsuleDate" value={dateChoice} onChange={(event) => setDateChoice(event.target.value)}>
                {DATE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {t(option.labelKey)}
                  </option>
                ))}
              </select>
              {dateChoice === 'custom' ? (
                <input
                  type="date"
                  value={customDate}
                  min={dateOnly(new Date(Date.now() + 86_400_000))}
                  onChange={(event) => setCustomDate(event.target.value)}
                  aria-label={t('capsules.editor.customDateAria')}
                />
              ) : null}
            </div>
            <div>
              <label htmlFor="capsuleMood">{t('capsules.editor.mood')}</label>
              <select id="capsuleMood" value={mood} onChange={(event) => setMood(event.target.value)}>
                {MOODS.map((item) => (
                  <option key={item.name} value={item.name}>
                    {item.emoji} {t(`mood.${item.key}`)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="privacy-explainer">
            <Icon name="lock" />
            <div>
              <b>{t('capsules.privacy.title')}</b>
              <span>{t('capsules.privacy.copy')}</span>
            </div>
          </div>

          {formError ? (
            <p className="auth-error" role="alert">
              {formError}
            </p>
          ) : null}

          <button className="primary capsule-save" type="button" onClick={() => void save()} disabled={saving}>
            {saving ? t('capsules.saving') : t('capsules.save')}
          </button>
        </section>

        {capsules.length > 0 ? <h2 className="discovery-section-title">{t('capsules.list.title')}</h2> : null}

        {listLoading ? <SkeletonList count={2} /> : null}

        {!listLoading && error ? (
          <div className="auth-error" role="alert">
            {error}
            <button className="text-link" type="button" onClick={() => void load()} style={{ marginLeft: 8 }}>
              {t('common.retry')}
            </button>
          </div>
        ) : null}


        {!listLoading && !error
          ? capsules.map((capsule) => {
              const isRevealed = revealed.has(capsule.id);
              const isOpen = capsule.isOpen || new Date(capsule.openAt).getTime() <= Date.now();
              return (
                <article className={`scheduled-capsule card${isOpen ? ' open' : ''}`} key={capsule.id}>
                  <div className="capsule-seal" aria-hidden>
                    <Icon name={isOpen ? 'calendar' : 'lock'} />
                  </div>
                  <div className="capsule-copy">
                    <span className="micro-label">
                      {remainingLabel(capsule, t, language).toUpperCase()}
                    </span>
                    <h2>{capsule.title}</h2>
                    <p>
                      {t('capsules.createdOn', { date: dateLabel(capsule.createdAt, language) })} ·{' '}
                      {capsule.mood ? `${MOOD_EMOJI[capsule.mood] ?? ''} ${moodLabel(t, capsule.mood)} · ` : ''}
                      {t('capsules.onlyYou')}
                    </p>
                    {isOpen && isRevealed ? <p className="capsule-content">{capsule.content}</p> : null}
                  </div>
                  <div className="capsule-actions">
                    {isOpen ? (
                      <button
                        className="secondary"
                        type="button"
                        onClick={() =>
                          setRevealed((prev) => {
                            const next = new Set(prev);
                            if (isRevealed) next.delete(capsule.id);
                            else next.add(capsule.id);
                            return next;
                          })
                        }
                      >
                        {isRevealed ? t('capsules.hide') : t('capsules.reveal')}
                      </button>
                    ) : null}
                    <button className="secondary" type="button" onClick={() => openManage(capsule)}>
                      {t('capsules.manage')}
                    </button>
                  </div>
                </article>
              );
            })
          : null}


        {guideOpen ? (
          <div className="modal-layer">
            <Guide58Modal type="capsule" onClose={() => setGuideOpen(false)} />
          </div>
        ) : null}
      </section>
    </WyFrame>
  );
}
