'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import Icon from './Icon';
import Guide58Modal from './Guide58Modal';
import Avatar from './Avatar';
import { Sheet, type SheetRow } from './Overlays';
import { V58_EMOTIONS, V58_TOPIC_NAMES } from '@/lib/v58Taxonomy';
import {
  VISUAL_CARD_PATTERNS,
  encodeVisualCard,
  patternImage,
  readableInk,
  type VisualCardPattern,
} from '@/lib/visualCards';
import { uploadAudio } from '@/lib/files';
import {
  addStoryStage,
  createStory,
  getMyStory,
  listMyStories,
  type MyStory,
  type MyStoryListItem,
} from '@/lib/stories';
import { LANGUAGES } from '@/lib/locales';
import { useI18n } from '@/components/providers/I18nProvider';

/**
 * Pantalla «Comparte tu relato» con el mismo marcado final que la entrega v58
 * (create() + capas v38/v53), conectada al backend real. Las hojas de estilo de
 * v58 ya están en withyouly-v58-parity.css, así que basta con reproducir el DOM.
 */

const TITLE_MAX = 100;
const CONTENT_MAX = 5000;
const DRAFT_KEY = 'withyouly-compose-draft';
const MAX_RECORD_SECONDS = 120;

type Mode = 'classic' | 'card' | 'audio';
type Accompaniment = '' | 'share' | 'experiences' | 'suggestions';
type CardStyle = 'violet' | 'hope' | 'calm' | 'dawn' | 'night' | 'minimal';

// SHARE_CARD_TEMPLATES de v58. `label` es la clave de traducción; el id es lo
// que se guarda en `visualCardTheme`.
const CARD_STYLES: Record<CardStyle, { label: string; from: string; to: string; ink: string; soft: string }> = {
  violet: { label: 'create.card.style.violet', from: '#6246F5', to: '#7942CC', ink: '#ffffff', soft: 'rgba(255,255,255,.17)' },
  hope: { label: 'create.card.style.hope', from: '#23704F', to: '#2D7D56', ink: '#ffffff', soft: 'rgba(255,255,255,.18)' },
  calm: { label: 'create.card.style.calm', from: '#146B78', to: '#187A7B', ink: '#ffffff', soft: 'rgba(255,255,255,.18)' },
  dawn: { label: 'create.card.style.dawn', from: '#fff0de', to: '#efb2c4', ink: '#38283f', soft: 'rgba(255,255,255,.4)' },
  night: { label: 'create.card.style.night', from: '#171f46', to: '#4d3d87', ink: '#ffffff', soft: 'rgba(255,255,255,.13)' },
  minimal: { label: 'create.card.style.minimal', from: '#ffffff', to: '#f3f0ff', ink: '#292432', soft: 'rgba(108,67,243,.1)' },
};
const CARD_STYLE_ORDER: CardStyle[] = ['violet', 'hope', 'calm', 'dawn', 'night', 'minimal'];


const ACCOMPANIMENT_CHOICES: { value: Accompaniment; titleKey: string; hintKey?: string }[] = [
  { value: 'share', titleKey: 'create.accompaniment.share.title', hintKey: 'create.accompaniment.share.hint' },
  { value: 'experiences', titleKey: 'create.accompaniment.experiences.title', hintKey: 'create.accompaniment.experiences.hint' },
  { value: 'suggestions', titleKey: 'create.accompaniment.suggestions.title', hintKey: 'create.accompaniment.suggestions.hint' },
  { value: '', titleKey: 'create.accompaniment.none.title' },
];

// El valor en español es lo que viaja al backend en `contentWarning`; la clave
// solo cambia la etiqueta visible.
const SENSITIVE_CHOICES = [
  { value: 'Duelo o pérdida', key: 'create.warning.choice.grief' },
  { value: 'Violencia o abuso', key: 'create.warning.choice.violence' },
  { value: 'Autolesión o crisis', key: 'create.warning.choice.selfHarm' },
  { value: 'Contenido sexual sensible', key: 'create.warning.choice.sexual' },
  { value: 'Otro tema difícil', key: 'create.warning.choice.other' },
];

const UPDATE_TYPES = [
  'Hubo una conversación',
  'Tomé una decisión o algo cambió',
  'Nueva reflexión',
  'Quiero cerrar este capítulo',
  'Sin clasificación',
];

// El backend guarda el cierre con su etiqueta histórica.
const UPDATE_KIND_VALUE: Record<string, string> = {
  'Quiero cerrar este capítulo': 'Cierre que deseo compartir',
};

// Etiquetas visibles; el valor enviado sigue siendo el texto en español.
const UPDATE_TYPE_KEYS: Record<string, string> = {
  'Hubo una conversación': 'create.update.conversation',
  'Tomé una decisión o algo cambió': 'create.update.decision',
  'Nueva reflexión': 'create.update.reflection',
  'Quiero cerrar este capítulo': 'create.update.close',
  'Sin clasificación': 'create.update.none',
};

const WAVE = Array.from({ length: 28 }, (_, i) => 8 + ((i * 7) % 24));

type Translate = (key: string, vars?: Record<string, string | number>) => string;

function sensitiveLabel(value: string, t: Translate) {
  const choice = SENSITIVE_CHOICES.find((item) => item.value === value);
  return choice ? t(choice.key) : value;
}

function patternLabel(id: string, fallback: string, t: Translate) {
  const key = `create.card.pattern.${id}`;
  const value = t(key);
  return value === key ? fallback : value;
}

function clock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${(seconds % 60).toString().padStart(2, '0')}`;
}

function initialsOf(name: string, fallback: string) {
  return name.trim().slice(0, 2).toUpperCase() || fallback;
}

function supportedMimeType(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  return ['audio/webm', 'audio/mp4', 'audio/ogg'].find((type) => MediaRecorder.isTypeSupported(type)) ?? null;
}

interface Props {
  characterName: string;
  avatarUrl?: string | null;
  onCreated: (story: MyStory, published: boolean) => void;
}

export default function CreateStoryV58({ characterName, avatarUrl, onCreated }: Props) {
  const { t } = useI18n();
  const alias = characterName || t('create.aliasFallback');

  const [mode, setMode] = useState<Mode>('classic');

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [accompaniment, setAccompaniment] = useState<Accompaniment>('');
  const [category, setCategory] = useState('');
  const [emotion, setEmotion] = useState('');
  const [kind, setKind] = useState<'new' | 'continuation'>('new');
  const [ownStories, setOwnStories] = useState<MyStoryListItem[]>([]);
  const [originId, setOriginId] = useState('');
  const [updateType, setUpdateType] = useState(UPDATE_TYPES[0]);
  const [music, setMusic] = useState('');
  const [sensitive, setSensitive] = useState('');
  const [externalShare, setExternalShare] = useState(true);
  const [guestRead, setGuestRead] = useState(true);
  const [language, setLanguage] = useState('');
  const [cardStyle, setCardStyle] = useState<CardStyle | 'custom'>('violet');
  const [customFrom, setCustomFrom] = useState('#ff8a5c');
  const [customTo, setCustomTo] = useState('#7b4dff');
  const [cardPattern, setCardPattern] = useState<VisualCardPattern>('none');

  const [showTranscript, setShowTranscript] = useState(true);
  const [transcript, setTranscript] = useState('');
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [audioId, setAudioId] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioDuration, setAudioDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');
  const [modal, setModal] = useState<null | 'sensitive' | 'preview' | 'music' | 'guide'>(null);
  const [sheet, setSheet] = useState<{ title: string; rows: SheetRow[] } | null>(null);
  const [musicQuery, setMusicQuery] = useState('');
  const [detailsOpen, setDetailsOpen] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const playerRef = useRef<HTMLAudioElement | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const restored = useRef(false);

  const audio = mode === 'audio';
  const continuation = kind === 'continuation';

  function notify(message: string) {
    setToast(message);
    window.setTimeout(() => setToast((current) => (current === message ? '' : current)), 2400);
  }

  // Borrador local: v58 lo guarda mientras se escribe.
  useEffect(() => {
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    restored.current = true;
    if (!raw) return;
    try {
      const d = JSON.parse(raw) as Record<string, unknown>;
      if (typeof d.title === 'string') setTitle(d.title);
      if (typeof d.content === 'string') setContent(d.content);
      if (typeof d.transcript === 'string') setTranscript(d.transcript);
      if (typeof d.music === 'string') setMusic(d.music);
      if (typeof d.sensitive === 'string') setSensitive(d.sensitive);
    } catch {
      /* borrador inválido */
    }
  }, []);

  useEffect(() => {
    if (!restored.current) return;
    const timer = window.setTimeout(() => {
      if (!title.trim() && !content.trim() && !transcript.trim()) return;
      window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ title, content, transcript, music, sensitive }));
    }, 500);
    return () => window.clearTimeout(timer);
  }, [title, content, transcript, music, sensitive]);

  // «Continuar relato» (Mis relatos) llega con ?continuar=<id>: igual que v58,
  // se abre una continuación de ese relato con «Nueva reflexión» y su tema.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('continuar');
    if (!id) return;
    setMode('classic');
    setKind('continuation');
    setOriginId(id);
    setUpdateType('Nueva reflexión');
    setDetailsOpen(true);
    void getMyStory(id).then((result) => {
      if (result.status !== 'ok') {
        setError(t('create.error.continuationNotFound'));
        return;
      }
      const story = result.data;
      // legacyTopic() de v58: las categorías antiguas equivalentes pasan a su tema.
      const legacy: Record<string, string> = { Relaciones: 'Pareja', Aprendizaje: 'Relación conmigo' };
      const topic = story.categories
        .map((name) => legacy[name] ?? name)
        .find((name) => V58_TOPIC_NAMES.includes(name));
      if (topic) setCategory(topic);
      // El relato aparece en el selector aunque no esté en la primera página de la lista.
      setOwnStories((current) =>
        current.some((item) => item.id === story.id)
          ? current
          : [{ id: story.id, title: story.title } as MyStoryListItem, ...current],
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!continuation) return;
    void listMyStories({ status: 'PUBLISHED' }).then((result) => {
      if (result.status !== 'ok') return;
      setOwnStories((current) => {
        const extra = current.filter((item) => !result.data.items.some((story) => story.id === item.id));
        return [...extra, ...result.data.items];
      });
      if (result.data.items[0]) setOriginId((current) => current || result.data.items[0].id);
    });
  }, [continuation]);

  useEffect(
    () => () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      recorderRef.current?.stream.getTracks().forEach((track) => track.stop());
    },
    [],
  );

  /* ---------- Audio ---------- */

  async function saveAudio(file: File, seconds: number) {
    setUploading(true);
    const result = await uploadAudio(file);
    setUploading(false);
    if (result.status !== 'ok') {
      setError(result.message);
      return;
    }
    setAudioId(result.data.id);
    setAudioUrl(result.data.fileUrl);
    setAudioDuration(seconds);
    setError('');
  }

  function stopRecording() {
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = null;
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
    setRecording(false);
  }

  async function toggleRecording() {
    if (recording) {
      stopRecording();
      notify(t('create.toast.recordingStopped'));
      return;
    }
    const mime = supportedMimeType();
    if (!mime || !navigator.mediaDevices?.getUserMedia) {
      notify(t('create.toast.recordingUnsupported'));
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      notify(t('create.toast.micDenied'));
      return;
    }
    const recorder = new MediaRecorder(stream, { mimeType: mime });
    chunksRef.current = [];
    let seconds = 0;
    recorder.ondataavailable = (event) => {
      if (event.data.size) chunksRef.current.push(event.data);
    };
    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      const blob = new Blob(chunksRef.current, { type: mime });
      const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
      void saveAudio(new File([blob], `relato-${Date.now()}.${ext}`, { type: mime }), seconds);
    };
    recorderRef.current = recorder;
    recorder.start();
    setElapsed(0);
    setRecording(true);
    timerRef.current = window.setInterval(() => {
      seconds += 1;
      setElapsed(seconds);
      if (seconds >= MAX_RECORD_SECONDS) stopRecording();
    }, 1000);
  }

  function clearAudio(message: string) {
    stopRecording();
    playerRef.current?.pause();
    setPlaying(false);
    setAudioId(null);
    setAudioUrl(null);
    setAudioDuration(0);
    setElapsed(0);
    notify(message);
  }

  function toggleListen() {
    const player = playerRef.current;
    if (!audioUrl || !player) {
      notify(t('create.toast.noAudioToPlay'));
      return;
    }
    if (playing) {
      player.pause();
      setPlaying(false);
    } else {
      void player.play();
      setPlaying(true);
    }
  }

  async function pickAudioFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const seconds = await new Promise<number>((resolve) => {
      const probe = document.createElement('audio');
      probe.preload = 'metadata';
      probe.onloadedmetadata = () => resolve(Number.isFinite(probe.duration) ? Math.round(probe.duration) : 0);
      probe.onerror = () => resolve(0);
      probe.src = URL.createObjectURL(file);
    });
    await saveAudio(file, seconds);
  }

  const recordTitle = recording
    ? t('create.audio.recording')
    : uploading
      ? t('create.audio.savingAudio')
      : audioId
        ? t('create.audio.ready')
        : t('create.audio.start');
  const recordTime = recording
    ? t('create.audio.elapsedOf', { time: clock(elapsed) })
    : audioId
      ? t('create.audio.durationRerecord', { time: clock(audioDuration) })
      : t('create.audio.maxDuration');

  /* ---------- Publicación ---------- */

  async function submit(publish: boolean) {
    if (saving || uploading) return;
    const finalTitle = title.trim();
    const body = audio ? transcript.trim() : content.trim();
    if (!continuation && finalTitle.length < 3) {
      setError(t('create.error.titleMin'));
      return;
    }
    if (audio && !audioId) {
      setError(t('create.error.audioRequired'));
      return;
    }
    if (!audio && !body) {
      setError(t('create.error.bodyRequired'));
      return;
    }
    if (continuation && !originId) {
      setError(t('create.error.originRequired'));
      return;
    }
    setError('');
    setSaving(true);
    setStatus(publish ? t('create.status.publishing') : t('create.status.savingDraft'));

    if (continuation) {
      const stage = await addStoryStage(originId, {
        content: body,
        audioAssetId: audio ? audioId ?? undefined : undefined,
        transcript: audio && showTranscript ? transcript.trim() || undefined : undefined,
        updateKind: UPDATE_KIND_VALUE[updateType] ?? updateType,
      });
      if (stage.status !== 'ok') {
        setSaving(false);
        setStatus('');
        setError(stage.message);
        return;
      }
      const parent = await getMyStory(originId);
      setSaving(false);
      if (parent.status !== 'ok') {
        setStatus('');
        setError(parent.message);
        return;
      }
      window.sessionStorage.removeItem(DRAFT_KEY);
      setStatus(t('create.status.continuationPublished'));
      onCreated(parent.data, true);
      return;
    }

    const result = await createStory({
      title: finalTitle,
      content: body,
      language: language || undefined,
      publish,
      visualCardTheme:
        mode === 'card'
          ? encodeVisualCard({
              preset: cardStyle === 'custom' ? null : cardStyle,
              from: customFrom,
              to: customTo,
              pattern: cardPattern,
            })
          : null,
      ...(accompaniment ? { accompaniment } : {}),
      contentWarning: sensitive || null,
      musicLabel: music || null,
      externalShare,
      guestReadable: externalShare && guestRead,
      categories: category ? [category] : [],
      emotions: emotion ? [emotion] : [],
      audioAssetId: audio ? audioId ?? undefined : undefined,
      audioTranscript: audio && showTranscript ? transcript.trim() || undefined : undefined,
    });
    setSaving(false);
    if (result.status !== 'ok') {
      setStatus('');
      setError(result.message);
      return;
    }
    window.sessionStorage.removeItem(DRAFT_KEY);
    setStatus(publish ? t('create.status.published') : t('create.status.draftSaved'));
    onCreated(result.data, publish);
  }

  /* ---------- Piezas compartidas ---------- */

  const tabs = (
    <div className="compose-tabs compose-tabs-three card" role="tablist" aria-label={t('create.tabsAria')}>
      {(
        [
          ['classic', 'edit', 'create.tab.text'],
          ['card', 'sparkle', 'create.tab.card'],
          ['audio', 'mic', 'create.tab.audio'],
        ] as const
      ).map(([value, icon, label]) => (
        <button
          key={value}
          type="button"
          className={mode === value ? 'active' : ''}
          role="tab"
          aria-selected={mode === value}
          onClick={() => {
            setMode(value);
            setError('');
          }}
        >
          <Icon name={icon} />
          <span>
            <b>{t(label)}</b>
          </span>
        </button>
      ))}
    </div>
  );

  const badge = (
    <>
      <div className="privacy-badge">
        <Icon name="lock" /> {t('create.publishingAs', { alias })}
      </div>
      {sensitive ? (
        <div className="sensitive-banner">
          <Icon name="shield" />
          <div>
            <b>{t('create.warning.added', { warning: sensitiveLabel(sensitive, t) })}</b>
            <small>{t('create.warning.hint')}</small>
          </div>
          <button type="button" className="text-link" onClick={() => setModal('sensitive')}>
            {t('create.change')}
          </button>
        </div>
      ) : null}
    </>
  );

  const prefix = audio ? 'audio' : 'story';
  const accompanimentField = (
    <fieldset className="accompaniment-options" aria-describedby={`${prefix}AccompanimentHelp ${prefix}AccompanimentContext`}>
      <legend>
        {t('create.accompaniment.title')}{' '}
        <span className="field-optional">{t('create.optional')}</span>
      </legend>
      <p id={`${prefix}AccompanimentHelp`}>{t('create.accompaniment.help')}</p>
      <div className="accompaniment-choices">
        {ACCOMPANIMENT_CHOICES.map((choice) => (
          <label className="accompaniment-choice" key={choice.titleKey}>
            <input
              type="radio"
              name={`${prefix}AccompanimentChoice`}
              value={choice.value}
              checked={accompaniment === choice.value}
              onChange={() => setAccompaniment(choice.value)}
            />
            <span>
              <b>{t(choice.titleKey)}</b>
              {choice.hintKey ? <small>{t(choice.hintKey)}</small> : null}
            </span>
          </label>
        ))}
      </div>
      <p className="accompaniment-context" id={`${prefix}AccompanimentContext`}>
        {t('create.accompaniment.context')}
      </p>
    </fieldset>
  );

  const metadataFields = (
    <div className="metadata-fields">
      <div>
        <label htmlFor={`${prefix}Category`}>
          {t('create.topic')}{' '}
          <span className="field-optional">{t('create.optional')}</span>
        </label>
        <select id={`${prefix}Category`} value={category} onChange={(event) => setCategory(event.target.value)}>
          <option value="">{t('create.topicNone')}</option>
          {V58_TOPIC_NAMES.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor={`${prefix}Emotion`}>
          {t('create.emotion')}{' '}
          <span className="field-optional">{t('create.optional')}</span>
        </label>
        <select id={`${prefix}Emotion`} value={emotion} onChange={(event) => setEmotion(event.target.value)}>
          <option value="">{t('create.emotionNone')}</option>
          {V58_EMOTIONS.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );

  const originOptions =
    ownStories.length === 0 ? (
      <option value="">{t('create.origin.none')}</option>
    ) : (
      ownStories.map((story) => (
        <option key={story.id} value={story.id}>
          {story.title}
        </option>
      ))
    );

  const draftAction = (
    <div className="compose-draft-action">
      <span>{t('create.draft.continueLater')}</span>
      <button type="button" className="ghost" onClick={() => void submit(false)} disabled={continuation}>
        {t('create.draft.save')}
      </button>
    </div>
  );

  const languageField = (
    <div className="story-language-field">
      <label htmlFor="storyLanguage">{t('create.language.label')}</label>
      <select id="storyLanguage" value={language} onChange={(event) => setLanguage(event.target.value)}>
        <option value="">{t('create.language.auto')}</option>
        {LANGUAGES.map((item) => (
          <option key={item.code} value={item.code}>
            {item.label}
          </option>
        ))}
      </select>
      <small>{t('create.language.hint')}</small>
    </div>
  );

  // updateMetadataSummary() de v58: «Tema · Emoción · Continuación».
  const detailsSummary =
    [category, emotion, continuation ? t('create.continuation') : ''].filter(Boolean).join(' · ') ||
    t('create.detailsSummaryEmpty');

  const summary = (
    <summary>
      <span>
        <b>
          {t('create.details')} <small>{t('create.optional')}</small>
        </b>
        <span data-compose-details-summary="">{detailsSummary}</span>
      </span>
      <Icon name="chevron" />
    </summary>
  );

  const feedback = (
    <>
      <p id="composeError" className="compose-error" role="alert" hidden={!error}>
        {error}
      </p>
      <p id="composeStatus" role="status" hidden={!status}>
        {status}
      </p>
    </>
  );

  const style =
    cardStyle === 'custom'
      ? (() => {
          const ink = readableInk(customFrom, customTo);
          return {
            label: 'create.card.custom',
            from: customFrom,
            to: customTo,
            ink,
            soft: ink === '#ffffff' ? 'rgba(255,255,255,.17)' : 'rgba(42,34,56,.10)',
          };
        })()
      : CARD_STYLES[cardStyle];
  const cardPatternImage = patternImage(cardPattern, style.ink);
  const cardSource = content.trim() || t('create.card.excerptPlaceholder');
  const cardExcerpt = cardSource.length > 260 ? `${cardSource.slice(0, 257).trim()}…` : cardSource;
  const cardTitle = title.trim() || t('create.card.titlePlaceholder');

  /* ---------- Render ---------- */

  return (
    <section className="screen">
      <div className="screen-heading">
        <div>
          <h1>{t('create.title')}</h1>
          <p>
            {audio ? t('create.subtitleAudio') : t('create.subtitleText')}
          </p>
        </div>
        {audio ? (
          <button className="guide-btn" type="button" onClick={() => setModal('guide')}>
            <Icon name="help" />
            <span>{t('create.guide')}</span>
          </button>
        ) : null}
      </div>

      {tabs}

      {!audio ? (
        <form
          className="editor card compose-editor"
          id="storyForm"
          onSubmit={(event) => {
            event.preventDefault();
            void submit(true);
          }}
        >
          {badge}
          <label htmlFor="storyTitle">{t('create.titleLabel')}</label>
          <input
            id="storyTitle"
            maxLength={TITLE_MAX}
            placeholder={t('create.titlePlaceholder')}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
          <label htmlFor="storyBody">{t('create.bodyLabel')}</label>
          <textarea
            id="storyBody"
            maxLength={CONTENT_MAX}
            placeholder={t('create.bodyPlaceholder')}
            value={content}
            onChange={(event) => setContent(event.target.value)}
          />
          <div className="char-count">
            <span id="charCount">{content.length}</span>
            {t('create.charSuffix')}
          </div>
          <p className="draft-status" role="status">
            {t('create.draft.autosave')}
          </p>

          {mode === 'card' ? (
            <section className="compose-card-appearance" aria-label={t('create.card.appearanceAria')}>
              <div className="feed-compose-preview">
                <span>{t('create.card.preview')}</span>
                <div data-compose-card-preview="">
                  <div
                    className={`feed-visual-card compose-card-preview${cardPatternImage ? ' has-pattern' : ''}`}
                    style={
                      {
                        '--feed-card-from': style.from,
                        '--feed-card-to': style.to,
                        '--feed-card-ink': style.ink,
                        '--feed-card-soft': style.soft,
                        ...(cardPatternImage ? { '--feed-card-pattern': cardPatternImage } : {}),
                      } as CSSProperties
                    }
                    role="group"
                    aria-label={t('create.card.previewAria', { title: cardTitle })}
                  >
                    <div className="feed-card-top">
                      <div className="feed-card-brand">
                        <span>♡</span>
                        <b>Withyouly</b>
                      </div>
                      {category ? <span className="feed-card-category">{category}</span> : null}
                    </div>
                    <div className="feed-card-copy">
                      <h3>{cardTitle}</h3>
                      <p>{cardExcerpt}</p>
                    </div>
                    <div className="feed-card-author">
                      <span>{initialsOf(characterName, t('create.youInitials'))}</span>
                      <b>{alias}</b>
                      <em>{t('create.preview')}</em>
                    </div>
                  </div>
                </div>
              </div>
              <details className="compose-card-styles">
                <summary>{t('create.card.changeStyle')}</summary>
                <div className="feed-style-picker">
                  {CARD_STYLE_ORDER.map((id) => (
                    <button
                      key={id}
                      type="button"
                      className={cardStyle === id ? 'selected' : ''}
                      aria-pressed={cardStyle === id}
                      onClick={() => setCardStyle(id)}
                    >
                      <i style={{ '--swatch-a': CARD_STYLES[id].from, '--swatch-b': CARD_STYLES[id].to } as CSSProperties} />
                      <span>{t(CARD_STYLES[id].label)}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    className={`custom-swatch${cardStyle === 'custom' ? ' selected' : ''}`}
                    aria-pressed={cardStyle === 'custom'}
                    onClick={() => setCardStyle('custom')}
                  >
                    <i style={{ '--swatch-a': customFrom, '--swatch-b': customTo } as CSSProperties} />
                    <span>{t('create.card.custom')}</span>
                  </button>
                </div>
                {cardStyle === 'custom' ? (
                  <div className="compose-card-custom">
                    <label>
                      <input
                        type="color"
                        value={customFrom}
                        onChange={(event) => setCustomFrom(event.target.value)}
                        aria-label={t('create.card.colorFromAria')}
                      />
                      <span>{t('create.card.colorFrom')}</span>
                    </label>
                    <label>
                      <input
                        type="color"
                        value={customTo}
                        onChange={(event) => setCustomTo(event.target.value)}
                        aria-label={t('create.card.colorToAria')}
                      />
                      <span>{t('create.card.colorTo')}</span>
                    </label>
                  </div>
                ) : null}
                <p className="compose-card-section-title">{t('create.card.pattern')}</p>
                <div className="compose-card-patterns" role="group" aria-label={t('create.card.patternAria')}>
                  {VISUAL_CARD_PATTERNS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={cardPattern === item.id ? 'selected' : ''}
                      aria-pressed={cardPattern === item.id}
                      onClick={() => setCardPattern(item.id)}
                    >
                      <i
                        style={{
                          backgroundImage: [patternImage(item.id, style.ink), `linear-gradient(135deg, ${style.from}, ${style.to})`]
                            .filter(Boolean)
                            .join(', '),
                        }}
                      />
                      <span>{patternLabel(item.id, item.label, t)}</span>
                    </button>
                  ))}
                </div>
              </details>
              <p className="compose-excerpt-note">
                {t('create.card.excerptNote')}
              </p>
            </section>
          ) : null}

          {accompanimentField}

          <details
            className="compose-details"
            open={detailsOpen}
            onToggle={(event) => setDetailsOpen(event.currentTarget.open)}
          >
            {summary}
            <div className="compose-details-body">
              {metadataFields}
              <div className="editor-grid">
                <div>
                  <label htmlFor="storyKind">{t('create.kind.label')}</label>
                  <select
                    id="storyKind"
                    value={kind}
                    onChange={(event) => setKind(event.target.value === 'continuation' ? 'continuation' : 'new')}
                  >
                    <option value="new">{t('create.kind.new')}</option>
                    <option value="continuation">{t('create.kind.continuation')}</option>
                  </select>
                </div>
                <div className={`update-fields${continuation ? ' show' : ''}`} id="updateFields">
                  <div>
                    <label htmlFor="originStory">{t('create.origin.label')}</label>
                    <select id="originStory" value={originId} onChange={(event) => setOriginId(event.target.value)}>
                      {originOptions}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="updateType">{t('create.updateType.label')}</label>
                    <select id="updateType" value={updateType} onChange={(event) => setUpdateType(event.target.value)}>
                      {UPDATE_TYPES.map((item) => (
                        <option key={item} value={item}>{t(UPDATE_TYPE_KEYS[item] ?? item)}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
              <label>{t('create.music.optional')}</label>
              <button
                type="button"
                className="secondary"
                onClick={() =>
                  setSheet({
                    title: t('create.music.link'),
                    rows: [
                      { label: t('create.music.searchSpotify'), icon: 'music', onClick: () => setModal('music') },
                      { label: t('create.music.pasteLink'), icon: 'share', onClick: () => setModal('music') },
                    ],
                  })
                }
              >
                <Icon name="music" /> {t('create.music.link')}
              </button>
              <div className="publish-safety-row">
                <button className="secondary" type="button" onClick={() => setModal('sensitive')}>
                  <Icon name="shield" /> {t('create.warning.add')}
                </button>
                <small>{t('create.warning.addHint')}</small>
              </div>
              <details className="publish-options">
                <summary>{t('create.privacy.title')}</summary>
                <label className="control-toggle">
                  <span>{t('create.privacy.externalShare')}</span>
                  <input
                    id="allowExternalShare"
                    type="checkbox"
                    checked={externalShare}
                    onChange={(event) => setExternalShare(event.target.checked)}
                  />
                </label>
                <label className="control-toggle">
                  <span>{t('create.privacy.guestRead')}</span>
                  <input
                    id="allowGuestRead"
                    type="checkbox"
                    checked={guestRead}
                    onChange={(event) => setGuestRead(event.target.checked)}
                  />
                </label>
              </details>
              {draftAction}
            </div>
            {languageField}
          </details>

          <div className="tip compose-privacy-hint">
            <Icon name="shield" />
            <span>{t('create.privacy.tip')}</span>
          </div>
          {feedback}
          <div className="editor-actions compose-publish-bar">
            <button type="button" className="secondary" onClick={() => setModal('preview')}>
              {t('create.preview')}
            </button>
            <button type="submit" className="primary" disabled={saving}>
              {mode === 'card' ? t('create.publish.card') : t('create.publish.story')}
            </button>
          </div>
        </form>
      ) : (
        <section className="audio-editor card compose-editor">
          {badge}
          <div className="audio-recording">
            <button
              type="button"
              className={`record-button${recording ? ' recording' : ''}`}
              aria-label={recording ? t('create.audio.stopRecording') : t('create.audio.startRecording')}
              onClick={() => void toggleRecording()}
              disabled={uploading}
            >
              <Icon name="mic" />
            </button>
            <h2 id="recordTitle">{recordTitle}</h2>
            <p id="recordTime">{recordTime}</p>
            <div className="record-wave">
              {WAVE.map((height, index) => (
                <i key={index} style={{ height }} />
              ))}
            </div>
            <div className="audio-review-controls">
              <button type="button" className="secondary" onClick={toggleListen}>
                <Icon name={playing ? 'pause' : 'play'} /> {playing ? t('create.audio.pause') : t('create.audio.listen')}
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => clearAudio(t('create.toast.audioDiscarded'))}
              >
                <Icon name="mic" /> {t('create.audio.rerecord')}
              </button>
              <button type="button" className="ghost danger-button" onClick={() => clearAudio(t('create.toast.audioDeleted'))}>
                <Icon name="trash" /> {t('create.audio.delete')}
              </button>
            </div>
            <p className="audio-record-note">{t('create.audio.note')}</p>
            <button type="button" className="text-link" onClick={() => fileRef.current?.click()} disabled={uploading}>
              {t('create.audio.upload')}
            </button>
            <input
              ref={fileRef}
              type="file"
              hidden
              accept="audio/mpeg,audio/mp4,audio/aac,audio/ogg,audio/webm,audio/wav"
              onChange={(event) => void pickAudioFile(event)}
            />
            {audioUrl ? (
              // eslint-disable-next-line jsx-a11y/media-has-caption
              <audio ref={playerRef} src={audioUrl} hidden onEnded={() => setPlaying(false)} />
            ) : null}
          </div>
          <div className="audio-warning">
            <Icon name="shield" />
            <div>
              <b>{t('create.audio.voiceWarningTitle')}</b>
              <p>{t('create.audio.voiceWarningCopy')}</p>
            </div>
          </div>
          <label htmlFor="audioTitle">{t('create.audio.titleLabel')}</label>
          <input
            id="audioTitle"
            maxLength={TITLE_MAX}
            placeholder={t('create.titlePlaceholder')}
            aria-label={t('create.audio.titleLabel')}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
          <p className="draft-status" role="status">
            {t('create.draft.autosave')}
          </p>
          {accompanimentField}
          <details
            className="compose-details"
            open={detailsOpen}
            onToggle={(event) => setDetailsOpen(event.currentTarget.open)}
          >
            {summary}
            <div className="compose-details-body">
              {metadataFields}
              <label htmlFor="audioKind">{t('create.kind.label')}</label>
              <select
                id="audioKind"
                value={kind}
                onChange={(event) => setKind(event.target.value === 'continuation' ? 'continuation' : 'new')}
              >
                <option value="new">{t('create.kind.new')}</option>
                <option value="continuation">{t('create.kind.continuation')}</option>
              </select>
              <div className="audio-origin-field" hidden={!continuation}>
                <label htmlFor="audioOrigin">{t('create.origin.label')}</label>
                <select id="audioOrigin" value={originId} onChange={(event) => setOriginId(event.target.value)}>
                  {originOptions}
                </select>
              </div>
              <label className="transcript-choice">
                <span>
                  <b>{t('create.audio.transcriptToggle')}</b>
                  <small>{t('create.audio.transcriptHint')}</small>
                </span>
                <input
                  type="checkbox"
                  id="showAudioTranscript"
                  checked={showTranscript}
                  onChange={(event) => setShowTranscript(event.target.checked)}
                />
              </label>
              <textarea
                id="audioTranscript"
                maxLength={CONTENT_MAX}
                placeholder={t('create.audio.transcriptPlaceholder')}
                value={transcript}
                hidden={!showTranscript}
                onChange={(event) => setTranscript(event.target.value)}
              />
              <div className="publish-safety-row">
                <button className="secondary" type="button" onClick={() => setModal('sensitive')}>
                  <Icon name="shield" /> {t('create.warning.add')}
                </button>
                <small>{t('create.warning.addHintShort')}</small>
              </div>
              {draftAction}
            </div>
            {languageField}
          </details>
          {feedback}
          <div className="editor-actions compose-publish-bar">
            <button type="button" className="secondary" onClick={() => setModal('preview')}>
              {t('create.preview')}
            </button>
            <button type="button" className="primary" onClick={() => void submit(true)} disabled={saving}>
              {t('create.publish.audio')}
            </button>
          </div>
        </section>
      )}

      {modal ? (
        <div className="modal-layer">
          {modal === 'guide' ? <Guide58Modal type="audio" onClose={() => setModal(null)} /> : null}

          {modal === 'sensitive' ? (
            <div className="modal" role="dialog" aria-modal="true">
              <div className="modal-head">
                <div>
                  <h2>{t('create.warning.title')}</h2>
                  <p>{t('create.warning.copy')}</p>
                </div>
                <button className="close" type="button" onClick={() => setModal(null)} aria-label={t('common.close')}>
                  <Icon name="x" />
                </button>
              </div>
              <div className="sensitive-options">
                {SENSITIVE_CHOICES.map((choice) => (
                  <button
                    key={choice.value}
                    type="button"
                    onClick={() => {
                      setSensitive(choice.value);
                      setModal(null);
                      notify(t('create.toast.warningAdded'));
                    }}
                  >
                    <Icon name="shield" />
                    <span>{t(choice.key)}</span>
                    <Icon name="chevron" />
                  </button>
                ))}
              </div>
              <button
                className="ghost"
                type="button"
                onClick={() => {
                  setSensitive('');
                  setModal(null);
                  notify(t('create.toast.warningRemoved'));
                }}
              >
                {t('create.warning.skip')}
              </button>
            </div>
          ) : null}

          {modal === 'music' ? (
            <div className="modal" role="dialog" aria-modal="true">
              <div className="modal-head">
                <div>
                  <h2>{t('create.music.link')}</h2>
                  <p>{t('create.music.copy')}</p>
                </div>
                <button className="close" type="button" onClick={() => setModal(null)} aria-label={t('common.close')}>
                  <Icon name="x" />
                </button>
              </div>
              <label className="search-input" style={{ margin: '16px 0' }}>
                <Icon name="search" />
                <input
                  value={musicQuery}
                  placeholder={t('create.music.placeholder')}
                  aria-label={t('create.music.searchAria')}
                  maxLength={120}
                  onChange={(event) => setMusicQuery(event.target.value)}
                />
              </label>
              <div className="story-list">
                {musicQuery.trim() ? (
                  <button
                    type="button"
                    className="settings-row card"
                    onClick={() => {
                      setMusic(musicQuery.trim());
                      setModal(null);
                      notify(t('create.music.toastLinked'));
                    }}
                  >
                    <span>
                      <Icon name="music" />
                    </span>
                    <span>
                      <b>{musicQuery.trim()}</b>
                      <small>{t('create.music.linkThis')}</small>
                    </span>
                    <span>
                      <Icon name="plus" />
                    </span>
                  </button>
                ) : null}
                {music ? (
                  <button
                    type="button"
                    className="settings-row card"
                    onClick={() => {
                      setMusic('');
                      setMusicQuery('');
                      setModal(null);
                      notify(t('create.music.toastRemoved'));
                    }}
                  >
                    <span>
                      <Icon name="music" />
                    </span>
                    <span>
                      <b>{music}</b>
                      <small>{t('create.music.linkedRemove')}</small>
                    </span>
                    <span>
                      <Icon name="x" />
                    </span>
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}

          {modal === 'preview' ? (
            <div className="modal preview-modal" role="dialog" aria-modal="true">
              <div className="modal-head">
                <div>
                  <span className="micro-label">{t('create.previewKicker')}</span>
                  <h2>{t('create.preview.title')}</h2>
                </div>
                <button className="close" type="button" onClick={() => setModal(null)} aria-label={t('common.close')}>
                  <Icon name="x" />
                </button>
              </div>
              <article className="preview-post">
                <div className="comment-head">
                  <Avatar initials={initialsOf(characterName, t('create.youInitials'))} avatarUrl={avatarUrl} />
                  <div>
                    <b>{alias}</b>
                    <div className="post-time">{t('create.preview.nowAlias')}</div>
                  </div>
                </div>
                <h3>{title.trim() || t('create.preview.untitled')}</h3>
                <p>
                  {audio
                    ? audioId
                      ? t('create.preview.audio', { time: clock(audioDuration) })
                      : t('create.preview.noAudio')
                    : content.trim() || t('create.preview.bodyPlaceholder')}
                </p>
                {audio && audioUrl ? (
                  // eslint-disable-next-line jsx-a11y/media-has-caption
                  <audio controls src={audioUrl} className="post-audio" />
                ) : null}
                {sensitive ? (
                  <span className="status-pill review">
                    {t('create.preview.warning', { warning: sensitiveLabel(sensitive, t) })}
                  </span>
                ) : null}
              </article>
              <div className="modal-actions">
                <button className="secondary" type="button" onClick={() => setModal(null)}>
                  {t('create.preview.keepEditing')}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {sheet ? (
        <div className="sheet-layer">
          <Sheet title={sheet.title} rows={sheet.rows} onClose={() => setSheet(null)} />
        </div>
      ) : null}

      <div className={`toast ${toast ? 'show' : ''}`} role="status">
        {toast}
      </div>
    </section>
  );
}
