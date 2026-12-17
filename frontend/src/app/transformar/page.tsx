'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { API_URL } from '@/lib/api';
import { ensureAccessToken, authFetch, logout as endSession, tokenStorage } from '@/lib/auth';
import type { CharacterSummary } from '@/components/feed/types';
import Icon from '@/components/wy/Icon';
import RightRail from '@/components/wy/RightRail';
import WyFrame, { type WyRoute } from '@/components/wy/Shell';
import { Sheet, type SheetRow } from '@/components/wy/Overlays';
import { listMyStories, type MyStoryListItem } from '@/lib/stories';
import PageSkeleton from '@/components/wy/PageSkeleton';
import { useI18n } from '@/components/providers/I18nProvider';

type CreativeFormat = 'Poema' | 'Canción' | 'Relato literario';
type CreativeTone = 'Esperanzador' | 'Íntimo' | 'Sereno' | 'Nostálgico';

type Translate = (key: string, vars?: Record<string, string | number>) => string;

const FORMATS: { value: CreativeFormat; icon: 'book' | 'music' | 'edit'; hintKey: string }[] = [
  { value: 'Poema', icon: 'book', hintKey: 'transform.format.poemHint' },
  { value: 'Canción', icon: 'music', hintKey: 'transform.format.songHint' },
  { value: 'Relato literario', icon: 'edit', hintKey: 'transform.format.literaryHint' },
];

const TONES: CreativeTone[] = ['Esperanzador', 'Íntimo', 'Sereno', 'Nostálgico'];

const FORMAT_KEYS: Record<CreativeFormat, string> = {
  Poema: 'transform.format.poem',
  Canción: 'transform.format.song',
  'Relato literario': 'transform.format.literary',
};

const TONE_KEYS: Record<CreativeTone, string> = {
  Esperanzador: 'transform.tone.hopeful',
  Íntimo: 'transform.tone.intimate',
  Sereno: 'transform.tone.calm',
  Nostálgico: 'transform.tone.nostalgic',
};

const TONE_OPENING_KEYS: Record<CreativeTone, string> = {
  Esperanzador: 'transform.opening.hopeful',
  Íntimo: 'transform.opening.intimate',
  Sereno: 'transform.opening.calm',
  Nostálgico: 'transform.opening.nostalgic',
};

const DRAFT_MAX = 5000;

function initialsOf(name?: string | null) {
  if (!name) return '?';
  return name.trim().slice(0, 2).toUpperCase();
}

function buildCreativeDraft(source: string, format: CreativeFormat, tone: CreativeTone, t: Translate): string {
  const opening = t(TONE_OPENING_KEYS[tone]);
  const lines = source
    .split(/(?<=[.!?])\s+/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (format === 'Canción') {
    return `${t('transform.songVerse')}\n${lines.join('\n')}\n\n${t('transform.songChorus')}\n${opening}`;
  }
  if (format === 'Poema') {
    return `${lines.join('\n\n')}\n\n${opening}`;
  }
  return `${opening}\n\n${source}`;
}

/** Glifos de formato de v58. */
const FORMAT_GLYPH: Record<string, string> = { Poema: '✦', Canción: '♫', 'Relato literario': '⌁' };

export default function TransformPage() {
  const router = useRouter();
  const { t } = useI18n();
  const [character, setCharacter] = useState<CharacterSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [sources, setSources] = useState<MyStoryListItem[]>([]);
  const [sourcesError, setSourcesError] = useState('');
  const [sourceId, setSourceId] = useState('');
  const [format, setFormat] = useState<CreativeFormat>('Poema');
  const [tone, setTone] = useState<CreativeTone>('Esperanzador');
  const [formError, setFormError] = useState('');

  const [draftOpen, setDraftOpen] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [draftError, setDraftError] = useState('');
  const requestedSource = useRef<string | null>(null);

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

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    requestedSource.current = params.get('source');
  }, []);

  const loadSources = useCallback(async () => {
    setSourcesError('');
    const [published, drafts] = await Promise.all([
      listMyStories({ status: 'PUBLISHED' }),
      listMyStories({ status: 'DRAFT' }),
    ]);

    if (published.status !== 'ok' && drafts.status !== 'ok') {
      setSources([]);
      setSourcesError(
        published.status === 'error' ? published.message : 'transform.error.loadSources',
      );
      return;
    }

    const merged = [
      ...(published.status === 'ok' ? published.data.items : []),
      ...(drafts.status === 'ok' ? drafts.data.items : []),
    ];
    const unique = merged.filter((story, index) => merged.findIndex((item) => item.id === story.id) === index);
    const usable = unique.filter((story) => !story.withdrawnAt && Boolean(story.opening?.content?.trim()));
    setSources(usable);

    const requested = requestedSource.current;
    setSourceId((current) => {
      if (current && usable.some((story) => story.id === current)) return current;
      if (requested && usable.some((story) => story.id === requested)) return requested;
      return usable[0]?.id ?? '';
    });
  }, []);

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
    if (!loading) void loadSources();
  }, [loading, loadSources]);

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
          label: t('settings.title'),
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

  const source = sources.find((item) => item.id === sourceId) ?? null;
  const sourceText = source?.opening?.content?.trim() ?? '';

  const openDraft = () => {
    setFormError('');
    if (!source) {
      setFormError(t('transform.error.chooseStory'));
      return;
    }
    if (sourceText.length < 20) {
      setFormError(t('transform.error.notEnoughText'));
      return;
    }
    setDraftError('');
    setDraftText(buildCreativeDraft(sourceText, format, tone, t));
    setDraftOpen(true);
  };

  const continueToComposer = () => {
    if (!source) {
      setDraftError(t('transform.error.chooseStory'));
      return;
    }
    const text = draftText.trim();
    if (text.length < 20) {
      setDraftError(t('transform.error.minChars'));
      return;
    }

    try {
      sessionStorage.setItem(
        'creativeDraft',
        JSON.stringify({
          title: `${t(FORMAT_KEYS[format])}: ${source.title}`.slice(0, 120),
          content: text,
          categories: source.categories,
          emotions: source.emotions.map((emotion) => emotion.name),
          language: source.language,
          countryCode: source.countryCode,
        }),
      );
    } catch {
      setDraftError(t('transform.error.prepareDraft'));
      return;
    }

    setDraftError('');
    setDraftOpen(false);
    router.push('/mis-relatos?compose=1');
  };

  const draftModal = draftOpen ? (
    <div className="modal transform-editor" role="dialog" aria-modal="true" aria-label={t('transform.draftAria')}>
      <div className="modal-head">
        <div>
          <span className="micro-label">{t('transform.draftKicker')}</span>
          <h2>{t('transform.draftTitle', { format: t(FORMAT_KEYS[format]).toLowerCase() })}</h2>
        </div>
        <button className="close" type="button" onClick={() => setDraftOpen(false)} aria-label={t('transform.closeDraftAria')}>
          <Icon name="x" />
        </button>
      </div>
      <p>{t('transform.draftCopy', { tone: t(TONE_KEYS[tone]) })}</p>
      <label className="field-label" htmlFor="creativeDraftText">
        {t('transform.draftLabel')}
      </label>
      <textarea
        id="creativeDraftText"
        className="field"
        maxLength={DRAFT_MAX}
        value={draftText}
        onChange={(event) => setDraftText(event.target.value)}
      />
      <div className="transform-count">
        {t('transform.charCount', { count: draftText.length, max: DRAFT_MAX })}
      </div>
      {draftError ? (
        <p className="auth-error" role="alert">
          {draftError}
        </p>
      ) : null}
      <div className="modal-actions">
        <button className="ghost" type="button" onClick={() => setDraftOpen(false)}>
          {t('transform.discard')}
        </button>
        <button className="primary" type="button" onClick={continueToComposer}>
          {t('transform.continueToPublish')}
        </button>
      </div>
    </div>
  ) : null;

  if (loading) {
    return (
      <PageSkeleton variant="form" />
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
      overlay={draftModal}
      sheet={sheet ? <Sheet title={sheet.title} rows={sheet.rows} onClose={() => setSheet(null)} /> : null}
      rightRail={
        <RightRail
          summaryHidden={summaryHidden}
          onToggleSummary={() => setSummaryHidden((value) => !value)}
          onMood={() => router.push('/mi-estado')}
        />
      }
    >
      <section className="screen transform-page">
        <div className="screen-heading">
          <div>
            <h1>{t('transform.title')}</h1>
            <p>{t('transform.copy')}</p>
          </div>
        </div>

        <section className="editor card">
          <div className="tip">{t('transform.tip')}</div>

          {sourcesError ? (
            <div className="auth-error" role="alert">
              {t(sourcesError)}
              <button className="text-link" type="button" onClick={() => void loadSources()} style={{ marginLeft: 8 }}>
                {t('common.retry')}
              </button>
            </div>
          ) : null}

          {!sourcesError && sources.length === 0 ? (
            <div className="transform-empty">
              <Icon name="book" />
              <h2>{t('transform.empty.title')}</h2>
              <p>{t('transform.empty.copy')}</p>
              <button className="secondary" type="button" onClick={() => router.push('/mis-relatos?compose=1')}>
                {t('transform.empty.cta')}
              </button>
            </div>
          ) : (
            <>
              <label>{t('transform.chooseFormat')}</label>
              <div className="option-cards">
                {FORMATS.map((item) => (
                  <button
                    key={item.value}
                    className={`option-card${format === item.value ? ' selected' : ''}`}
                    type="button"
                    aria-pressed={format === item.value}
                    onClick={() => setFormat(item.value)}
                  >
                    <span>{FORMAT_GLYPH[item.value] ?? '✦'}</span>
                    <b>{t(FORMAT_KEYS[item.value])}</b>
                    <small>{t(item.hintKey)}</small>
                  </button>
                ))}
              </div>

              <label>{t('transform.tone')}</label>
              <div className="filter-row">
                  {TONES.map((item) => (
                    <button
                      key={item}
                      className={`filter-pill${tone === item ? ' active' : ''}`}
                      type="button"
                      aria-pressed={tone === item}
                      onClick={() => setTone(item)}
                    >
                      {t(TONE_KEYS[item])}
                    </button>
                ))}
              </div>

              <label htmlFor="creativeOrigin">{t('transform.originLabel')}</label>
              <select
                id="creativeOrigin"
                aria-label={t('transform.originAria')}
                value={sourceId}
                onChange={(event) => {
                  setSourceId(event.target.value);
                  setFormError('');
                }}
              >
                {sources.map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>

              {formError ? (
                <p className="auth-error" role="alert">
                  {formError}
                </p>
              ) : null}

              <div className="editor-actions">
                <button className="ghost" type="button" onClick={() => router.push('/mis-relatos')}>
                  {t('common.cancel')}
                </button>
                <div>
                  <button className="primary" style={{ padding: '11px 18px' }} type="button" onClick={openDraft} disabled={!source}>
                    <Icon name="sparkle" /> {t('transform.createDraft')}
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      </section>
    </WyFrame>
  );
}
