'use client';

import { useEffect, useRef, useState } from 'react';
import Icon from './Icon';
import AudioRecorder from './AudioRecorder';
import VisualStoryCard from './VisualStoryCard';
import StoryTaxonomyFields from './StoryTaxonomyFields';
import { fetchTaxonomy, type TaxonomyCatalog } from '@/lib/taxonomy';
import { uploadAudio, uploadFile } from '@/lib/files';
import { fetchAccount } from '@/lib/account';
import {
  addStoryStage,
  createStory,
  getMyStory,
  listMyStories,
  type MyStory,
  type MyStoryListItem,
  type StoryVisibility,
} from '@/lib/stories';
import { COUNTRIES, LANGUAGES } from '@/lib/locales';
import { VISUAL_CARD_THEMES, type VisualCardTheme } from '@/lib/visualCards';
import { useI18n } from '@/components/providers/I18nProvider';
import { regionName } from '@/lib/i18n/format';

const TITLE_MAX = 120;
const CONTENT_MAX = 5000;
const MAX_EMOTIONS = 5;
const MAX_TAGS = 10;

/** Etiquetas de los temas de tarjeta; los seis de v58 ya tienen clave propia. */
const CARD_THEME_KEYS: Record<string, string> = {
  lavender: 'create.card.theme.lavender',
  sunset: 'create.card.theme.sunset',
  forest: 'create.card.theme.forest',
  ocean: 'create.card.theme.ocean',
  rose: 'create.card.theme.rose',
  paper: 'create.card.theme.paper',
  violet: 'create.card.style.violet',
  hope: 'create.card.style.hope',
  calm: 'create.card.style.calm',
  dawn: 'create.card.style.dawn',
  night: 'create.card.style.night',
  minimal: 'create.card.style.minimal',
};

const CARD_THEME_DESC_KEYS: Record<string, string> = {
  lavender: 'create.card.theme.lavenderDesc',
  sunset: 'create.card.theme.sunsetDesc',
  forest: 'create.card.theme.forestDesc',
  ocean: 'create.card.theme.oceanDesc',
  rose: 'create.card.theme.roseDesc',
  paper: 'create.card.theme.paperDesc',
  violet: 'create.card.theme.violetDesc',
  hope: 'create.card.theme.hopeDesc',
  calm: 'create.card.theme.calmDesc',
  dawn: 'create.card.theme.dawnDesc',
  night: 'create.card.theme.nightDesc',
  minimal: 'create.card.theme.minimalDesc',
};

type StoryFormat = 'text' | 'card' | 'audio';

export interface StoryDraftSeed {
  title?: string;
  content?: string;
  categories?: string[];
  emotions?: string[];
  tags?: string[];
  language?: string;
  countryCode?: string | null;
  visualCardTheme?: VisualCardTheme | null;
}

interface Props {
  onCreated: (story: MyStory, published: boolean) => void;
  onCancel: () => void;
  initialDraft?: StoryDraftSeed;
  /** `minimal` se usa en el feed: título y cuerpo sin bordes, herramientas discretas. */
  variant?: 'default' | 'minimal';
  heading?: string;
  headingHint?: string;
  characterName?: string;
}

/**
 * Formulario de publicación de un relato. `minimal` se incrusta en el bloque del
 * feed (sin modal ni campos con borde); el estilo por defecto se usa en el modal.
 */
export default function StoryForm({
  onCreated,
  onCancel,
  initialDraft,
  variant = 'default',
  heading,
  headingHint,
  characterName,
}: Props) {
  const minimal = variant === 'minimal';
  const { t, language: uiLanguage } = useI18n();

  const [catalog, setCatalog] = useState<TaxonomyCatalog | null>(null);
  const [catalogError, setCatalogError] = useState('');

  const [title, setTitle] = useState(initialDraft?.title ?? '');
  const [content, setContent] = useState(initialDraft?.content ?? '');
  const [category, setCategory] = useState<string | null>(initialDraft?.categories?.[0] ?? null);
  const [emotions, setEmotions] = useState<string[]>(initialDraft?.emotions ?? []);
  const [tags, setTags] = useState<string[]>(initialDraft?.tags ?? []);
  const [language, setLanguage] = useState(initialDraft?.language ?? 'es');
  const [countryCode, setCountryCode] = useState(initialDraft?.countryCode ?? '');
  const [visibility, setVisibility] = useState<StoryVisibility>('PUBLIC');
  const [mediaId, setMediaId] = useState<string | null>(null);
  const [mediaName, setMediaName] = useState('');
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [audioId, setAudioId] = useState<string | null>(null);
  const [audioName, setAudioName] = useState('');
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [transcript, setTranscript] = useState('');
  const [format, setFormat] = useState<StoryFormat>(
    initialDraft?.visualCardTheme ? 'card' : 'text',
  );
  const [cardTheme, setCardTheme] = useState<VisualCardTheme>(
    initialDraft?.visualCardTheme ?? 'lavender',
  );
  const [previewOpen, setPreviewOpen] = useState(false);
  // Los detalles opcionales se pliegan para que el flujo principal quede limpio.
  const [showOptions, setShowOptions] = useState(false);
  const [publicationKind, setPublicationKind] = useState<'new' | 'continuation'>('new');
  const [continuationId, setContinuationId] = useState('');
  const [continuationKind, setContinuationKind] = useState('Nueva reflexión');
  const [ownStories, setOwnStories] = useState<MyStoryListItem[]>([]);
  const [ownStoriesLoading, setOwnStoriesLoading] = useState(false);
  const [contentWarning, setContentWarning] = useState('');
  const [musicLabel, setMusicLabel] = useState('');
  const [externalShare, setExternalShare] = useState(true);
  const [guestReadable, setGuestReadable] = useState(true);
  const [draftStatus, setDraftStatus] = useState('');

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState<'draft' | 'publish' | null>(null);
  const [done, setDone] = useState(false);
  const [action, setAction] = useState<'draft' | 'publish'>('publish');
  const [error, setError] = useState('');

  const fileInput = useRef<HTMLInputElement>(null);
  const audioInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    void fetchAccount().then((result) => {
      if (!active || result.status !== 'ok') return;
      if (initialDraft?.language === undefined) setLanguage(result.data.preferences.language || 'es');
      if (initialDraft?.countryCode === undefined) setCountryCode(result.data.preferences.countryCode ?? '');
    });
    return () => {
      active = false;
    };
  }, [initialDraft?.language, initialDraft?.countryCode]);

  useEffect(() => {
    if (initialDraft) return;
    const raw = window.sessionStorage.getItem('withyouly-compose-draft');
    if (!raw) return;
    try {
      const draft = JSON.parse(raw) as Record<string, unknown>;
      if (typeof draft.title === 'string') setTitle(draft.title);
      if (typeof draft.content === 'string') setContent(draft.content);
      if (typeof draft.transcript === 'string') setTranscript(draft.transcript);
      if (typeof draft.category === 'string') setCategory(draft.category);
      if (Array.isArray(draft.emotions)) setEmotions(draft.emotions.filter((item): item is string => typeof item === 'string'));
      if (Array.isArray(draft.tags)) setTags(draft.tags.filter((item): item is string => typeof item === 'string'));
      if (typeof draft.contentWarning === 'string') setContentWarning(draft.contentWarning);
      if (typeof draft.musicLabel === 'string') setMusicLabel(draft.musicLabel);
      if (draft.externalShare === false) setExternalShare(false);
      if (draft.guestReadable === false) setGuestReadable(false);
      setDraftStatus('create.draft.recovered');
    } catch {
      /* borrador local inválido */
    }
  }, [initialDraft]);

  useEffect(() => {
    if (initialDraft) return;
    const timer = window.setTimeout(() => {
      const draft = {
        title,
        content,
        transcript,
        category,
        emotions,
        tags,
        contentWarning,
        musicLabel,
        externalShare,
        guestReadable,
      };
      if (!title.trim() && !content.trim() && !transcript.trim() && !musicLabel.trim()) return;
      window.sessionStorage.setItem('withyouly-compose-draft', JSON.stringify(draft));
      setDraftStatus('create.draft.saved');
    }, 600);
    return () => window.clearTimeout(timer);
  }, [
    title,
    content,
    transcript,
    category,
    emotions,
    tags,
    contentWarning,
    musicLabel,
    externalShare,
    guestReadable,
    initialDraft,
  ]);

  useEffect(() => {
    if (publicationKind !== 'continuation' || ownStories.length > 0) return;
    setOwnStoriesLoading(true);
    void listMyStories({ status: 'PUBLISHED' }).then((result) => {
      if (result.status === 'ok') {
        setOwnStories(result.data.items);
        if (!continuationId && result.data.items[0]) setContinuationId(result.data.items[0].id);
      }
      setOwnStoriesLoading(false);
    });
  }, [publicationKind, ownStories.length, continuationId]);

  useEffect(() => {
    let active = true;
    void fetchTaxonomy().then((result) => {
      if (!active) return;
      if (result.status === 'ok') setCatalog(result.data);
      else setCatalogError(result.message);
    });
    return () => {
      active = false;
    };
  }, []);

  async function pickImage(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setUploading(true);
    setError('');
    const result = await uploadFile(file);
    setUploading(false);

    if (result.status === 'ok') {
      setMediaId(result.data.id);
      setMediaName(result.data.originalName ?? t('create.attachment.imageFallback'));
      setMediaUrl(result.data.fileUrl);
      return;
    }
    setError(result.message);
  }

  async function pickAudio(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setUploading(true);
    setError('');
    const result = await uploadAudio(file);
    setUploading(false);

    if (result.status === 'ok') {
      setAudioId(result.data.id);
      setAudioName(result.data.originalName ?? t('create.attachment.audioFallback'));
      setAudioUrl(result.data.fileUrl);
      setTranscript('');
      return;
    }
    setError(result.message);
  }

  const continuation = publicationKind === 'continuation';
  const titleReady = continuation || title.trim().length >= 3;
  const contentReady =
    format === 'audio'
      ? Boolean(audioId)
      : content.trim().length > 0 || Boolean(mediaId);
  const canSubmit =
    titleReady &&
    contentReady &&
    (!continuation || Boolean(continuationId)) &&
    !saving &&
    !uploading &&
    !done;

  async function submit(publish: boolean) {
    if (saving || uploading || done) return;
    if (!canSubmit) {
      // v58 no deshabilita los botones: valida al enviar y explica qué falta.
      setError(
        !titleReady
          ? t('create.error.titleMin')
          : !contentReady
            ? format === 'audio'
              ? t('create.error.audioRequired')
              : t('create.error.bodyRequired')
            : t('create.error.originRequired'),
      );
      return;
    }
    setSaving(publish ? 'publish' : 'draft');
    setAction(publish ? 'publish' : 'draft');
    setError('');

    const audioStory = format === 'audio';

    if (continuation) {
      const stage = await addStoryStage(continuationId, {
        content: audioStory ? transcript.trim() : content.trim(),
        mediaAssetId: audioStory ? undefined : mediaId ?? undefined,
        audioAssetId: audioStory ? audioId ?? undefined : undefined,
        transcript: audioStory ? transcript.trim() || undefined : undefined,
        updateKind: continuationKind,
      });

      if (stage.status !== 'ok') {
        setSaving(null);
        setError(stage.message);
        return;
      }

      const parent = await getMyStory(continuationId);
      setSaving(null);

      if (parent.status !== 'ok') {
        setError(parent.message);
        return;
      }

      window.sessionStorage.removeItem('withyouly-compose-draft');
      setDone(true);
      window.setTimeout(() => onCreated(parent.data, true), 1000);
      return;
    }

    const result = await createStory({
      title: title.trim(),
      content: audioStory ? transcript.trim() : content.trim(),
      language,
      countryCode: countryCode || null,
      visibility,
      publish,
      visualCardTheme: format === 'card' ? cardTheme : null,
      contentWarning: contentWarning || null,
      musicLabel: musicLabel.trim() || null,
      externalShare,
      guestReadable,
      categories: category ? [category] : [],
      emotions,
      tags,
      mediaAssetId: audioStory ? undefined : mediaId ?? undefined,
      audioAssetId: audioStory ? audioId ?? undefined : undefined,
      audioTranscript: audioStory ? transcript.trim() || undefined : undefined,
    });

    setSaving(null);

    if (result.status === 'ok') {
      window.sessionStorage.removeItem('withyouly-compose-draft');
      setDone(true);
      window.setTimeout(() => onCreated(result.data, publish), 1000);
      return;
    }

    setError(result.message);
    setDone(false);
  }

  const options = (
    <>
      {catalogError ? <p className="hint" style={{ marginTop: 10 }}>{catalogError}</p> : null}

      <StoryTaxonomyFields
        catalog={catalog}
        visibility={visibility}
        category={category}
        emotions={emotions}
        tags={tags}
        onCategory={setCategory}
        onVisibility={setVisibility}
        onEmotions={setEmotions}
        onTags={setTags}
        maxEmotions={MAX_EMOTIONS}
        maxTags={MAX_TAGS}
      />
      <div className="story-locale-fields">
        <label className="field-label" htmlFor="storyLanguage">
          {t('create.language.label')}
          <select id="storyLanguage" value={language} onChange={(event) => setLanguage(event.target.value)}>
            {LANGUAGES.map((item) => (
              <option key={item.code} value={item.code}>{item.label}</option>
            ))}
          </select>
        </label>
        <label className="field-label" htmlFor="storyCountry">
          {t('create.country.label')} <span>{t('create.optional')}</span>
          <select id="storyCountry" value={countryCode} onChange={(event) => setCountryCode(event.target.value)}>
            <option value="">{t('create.country.none')}</option>
            {COUNTRIES.map((item) => (
              <option key={item.code} value={item.code}>
                {regionName(uiLanguage, item.code, item.label)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="compose-advanced-settings">
        <label className="field-label" htmlFor="storyWarning">
          {t('create.warning.title')} <span>{t('create.optional')}</span>
          <select id="storyWarning" value={contentWarning} onChange={(event) => setContentWarning(event.target.value)}>
            <option value="">{t('create.warning.none')}</option>
            <option value="Duelo">{t('create.warning.choice.grief')}</option>
            <option value="Violencia">{t('create.warning.choice.violence')}</option>
            <option value="Autolesión">{t('create.warning.choice.selfHarm')}</option>
            <option value="Tema difícil">{t('create.warning.choice.other')}</option>
          </select>
        </label>
        <label className="field-label" htmlFor="storyMusic">
          {t('create.music.label')} <span>{t('create.optional')}</span>
          <input
            id="storyMusic"
            className="field"
            type="text"
            value={musicLabel}
            maxLength={120}
            placeholder={t('create.music.placeholder')}
            onChange={(event) => setMusicLabel(event.target.value)}
          />
        </label>
        <label className="compose-toggle">
          <span>
            <b>{t('create.privacy.externalShare')}</b>
            <small>{t('create.privacy.externalShareHint')}</small>
          </span>
          <input
            type="checkbox"
            checked={externalShare}
            onChange={(event) => {
              setExternalShare(event.target.checked);
              if (!event.target.checked) setGuestReadable(false);
            }}
          />
        </label>
        <label className="compose-toggle">
          <span>
            <b>{t('create.privacy.guestRead')}</b>
            <small>{t('create.privacy.guestReadHint')}</small>
          </span>
          <input
            type="checkbox"
            checked={guestReadable}
            disabled={!externalShare}
            onChange={(event) => setGuestReadable(event.target.checked)}
          />
        </label>
      </div>
    </>
  );

  return (
    <div className={`story-form ${minimal ? 'minimal' : ''}`}>
      {saving !== null || done ? (
        <div className="composer-overlay" role="status" aria-live="polite">
          <div className="composer-progress">
            {done ? (
              <div className="pop-check">
                <Icon name="check" />
              </div>
            ) : (
              <div className="spinner" />
            )}
            <b>
              {done
                ? action === 'publish'
                  ? t('create.done.published')
                  : t('create.done.draftSaved')
                : t('create.savingStory')}
            </b>
            <span className="hint" style={{ margin: 0 }}>
              {done ? t('create.done.hint') : t('create.momentPlease')}
            </span>
          </div>
        </div>
      ) : null}

      {heading ? (
        <div style={{ marginTop: 4 }}>
          <b>{heading}</b>
          {headingHint ? <p className="hint" style={{ margin: '2px 0 0' }}>{headingHint}</p> : null}
        </div>
      ) : null}

      {error ? (
        <p className="auth-error" role="alert" style={{ marginTop: 10 }}>
          {error}
        </p>
      ) : null}
      {draftStatus ? <p className="hint compose-draft-status">{t(draftStatus)}</p> : null}

      {continuation ? (
        <label className="field-label">
          {t('create.origin.label')}
          <select
            className="field"
            value={continuationId}
            onChange={(event) => setContinuationId(event.target.value)}
            disabled={ownStoriesLoading}
          >
            {ownStories.length === 0 ? (
              <option value="">
                {ownStoriesLoading ? t('create.origin.loading') : t('create.origin.none')}
              </option>
            ) : (
              ownStories.map((story) => (
                <option key={story.id} value={story.id}>
                  {story.title}
                </option>
              ))
            )}
          </select>
        </label>
      ) : null}

      {continuation ? (
        <label className="field-label">
          {t('create.updateType.label')}
          <select
            className="field"
            value={continuationKind}
            onChange={(event) => setContinuationKind(event.target.value)}
          >
            <option value="Hubo una conversación">{t('create.update.conversation')}</option>
            <option value="Tomé una decisión o algo cambió">{t('create.update.decision')}</option>
            <option value="Nueva reflexión">{t('create.update.reflection')}</option>
            <option value="Cierre que deseo compartir">{t('create.update.close')}</option>
            <option value="Sin clasificación">{t('create.update.none')}</option>
          </select>
        </label>
      ) : null}

      <div
        className={minimal ? 'compose-tabs' : 'compose-tabs compose-tabs-three card'}
        role="tablist"
        aria-label={t('create.tabsAria')}
      >
        <button
          type="button"
          role="tab"
          aria-selected={format === 'text'}
          className={format === 'text' ? 'active' : undefined}
          onClick={() => setFormat('text')}
        >
          <Icon name="edit" />
          <span>
            <b>{t('create.tab.text')}</b>
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={format === 'card'}
          className={format === 'card' ? 'active' : undefined}
          onClick={() => setFormat('card')}
          disabled={continuation}
          title={continuation ? t('create.tab.cardDisabledHint') : undefined}
        >
          <Icon name="sparkle" />
          <span>
            <b>{t('create.tab.card')}</b>
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={format === 'audio'}
          className={format === 'audio' ? 'active' : undefined}
          onClick={() => setFormat('audio')}
        >
          <Icon name="music" />
          <span>
            <b>{t('create.tab.audio')}</b>
          </span>
        </button>
      </div>

      <div className={minimal ? undefined : 'editor card compose-editor'}>

      {!minimal ? (
        <div className="privacy-badge">
          <Icon name="lock" />{' '}
          {t('create.publishingAs', { alias: characterName || t('create.aliasFallback') })}
        </div>
      ) : null}

      {format !== 'audio' ? (minimal ? (
        <>
          {!continuation ? (
            <input
              className="composer-title"
              type="text"
              value={title}
              maxLength={TITLE_MAX}
              placeholder={t('create.titleLabel')}
              onChange={(event) => setTitle(event.target.value)}
            />
          ) : null}
          <textarea
            className="composer-body"
            value={content}
            maxLength={CONTENT_MAX}
            placeholder={t('create.bodyPlaceholderShort')}
            onChange={(event) => setContent(event.target.value)}
          />
        </>
      ) : (
        <>
          {!continuation ? (
            <>
              <label htmlFor="storyTitle">{t('create.titleLabel')}</label>
              <input
                id="storyTitle"
                type="text"
                value={title}
                maxLength={TITLE_MAX}
                placeholder={t('create.titlePlaceholder')}
                onChange={(event) => setTitle(event.target.value)}
              />
            </>
          ) : null}

          <label htmlFor="storyBody">{t('create.bodyLabel')}</label>
          <textarea
            id="storyBody"
            value={content}
            maxLength={CONTENT_MAX}
            placeholder={t('create.bodyPlaceholder')}
            onChange={(event) => setContent(event.target.value)}
          />
          <div className="char-count">
            <span>{content.length}</span>{t('create.charSuffix')}
          </div>
          <p className="draft-status" role="status">
            {t('create.draft.saveFromDetails')}
          </p>
        </>
      )) : (
        <>
          <label htmlFor="storyTitle">{t('create.titleLabel')}</label>
          <input
            id="storyTitle"
            type="text"
            value={title}
            maxLength={TITLE_MAX}
            placeholder={t('create.titlePlaceholder')}
            onChange={(event) => setTitle(event.target.value)}
          />
        </>
      )}



      {format === 'card' ? (
        <div className="story-card-picker">
          <div className="story-card-picker-head">
            <div>
              <b>{t('create.card.designTitle')}</b>
              <span className="hint">{t('create.card.designCopy')}</span>
            </div>
          </div>
          <div className="story-card-themes" role="group" aria-label={t('create.card.themeAria')}>
            {VISUAL_CARD_THEMES.map((theme) => (
              <button
                key={theme.id}
                type="button"
                className={`story-card-theme theme-${theme.id}${
                  cardTheme === theme.id ? ' active' : ''
                }`}
                aria-pressed={cardTheme === theme.id}
                title={
                  CARD_THEME_DESC_KEYS[theme.id]
                    ? t(CARD_THEME_DESC_KEYS[theme.id])
                    : theme.description
                }
                onClick={() => setCardTheme(theme.id)}
              >
                <span aria-hidden />
                {CARD_THEME_KEYS[theme.id] ? t(CARD_THEME_KEYS[theme.id]) : theme.label}
              </button>
            ))}
          </div>
          <VisualStoryCard
            theme={cardTheme}
            title={title.trim() || t('create.card.titlePlaceholder')}
            text={content.trim() || t('create.card.textPlaceholder')}
            category={category}
            author={t('common.you')}
            compact
            preview
          />
        </div>
      ) : null}

      {format === 'audio' ? (
        <>
          <div className="audio-privacy-note">
            <Icon name="shield" />
            <div>
              <b>{t('create.audio.voiceWarningTitle')}</b>
              <p>{t('create.audio.voiceWarningCopy')}</p>
            </div>
          </div>
          <AudioRecorder
            audioUrl={audioUrl}
            transcript={transcript}
            language={language}
            disabled={uploading || saving !== null || done}
            onRecorded={(recorded) => {
              setAudioId(recorded.id);
              setAudioName(recorded.name);
              setAudioUrl(recorded.url);
              setTranscript(recorded.transcript);
            }}
            onClear={() => {
              setAudioId(null);
              setAudioName('');
              setAudioUrl(null);
              setTranscript('');
            }}
            onTranscriptChange={setTranscript}
          />
          <div className="audio-upload-row">
            <button
              className="secondary"
              type="button"
              onClick={() => audioInput.current?.click()}
              disabled={uploading || saving !== null || done}
            >
              <Icon name="music" />{' '}
              {audioName ? t('create.audio.changeFile') : t('create.audio.upload')}
            </button>
            <span className="hint">{t('create.audio.uploadHint')}</span>
          </div>
        </>
      ) : null}

      <input
        ref={fileInput}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={(event) => void pickImage(event)}
        className="hidden"
        aria-label={t('create.attachment.chooseImage')}
      />
      <input
        ref={audioInput}
        type="file"
        accept="audio/mpeg,audio/mp4,audio/aac,audio/ogg,audio/webm,audio/wav"
        onChange={(event) => void pickAudio(event)}
        className="hidden"
        aria-label={t('create.attachment.chooseAudio')}
      />

      {minimal ? (
        <div className="composer-toolbar">
          <div className="toolbar-tools">
            <button
              type="button"
              className={`tool ${mediaName ? 'on' : ''}`}
              onClick={() => fileInput.current?.click()}
              disabled={uploading}
              title={mediaName ? t('create.attachment.changeImage') : t('create.attachment.addImage')}
              aria-label={t('create.attachment.addImage')}
            >
              <Icon name="sparkle" />
            </button>
            <button
              type="button"
              className={`tool ${audioName ? 'on' : ''}`}
              onClick={() => audioInput.current?.click()}
              disabled={uploading}
              title={audioName ? t('create.attachment.changeAudio') : t('create.attachment.addAudio')}
              aria-label={t('create.attachment.addAudio')}
            >
              <Icon name="music" />
            </button>
            <button
              type="button"
              className={`tool ${showOptions ? 'on' : ''}`}
              onClick={() => setShowOptions((value) => !value)}
              title={showOptions ? t('create.options.hide') : t('create.options.toggleTitle')}
              aria-label={showOptions ? t('create.options.hide') : t('create.options.show')}
            >
              <Icon name="settings" />
            </button>
          </div>

          <div className="toolbar-actions">
            <button className="ghost sm" type="button" onClick={() => void submit(false)} disabled={!canSubmit}>
              {saving === 'draft' ? '…' : t('common.draft')}
            </button>
            <button className="primary sm" type="button" onClick={() => void submit(true)} disabled={!canSubmit}>
              {saving === 'publish' ? '…' : t('common.publish')}
            </button>
            <button className="tool" type="button" onClick={onCancel} title={t('common.cancel')} aria-label={t('common.cancel')}>
              <Icon name="x" />
            </button>
          </div>
        </div>
      ) : (
        <details className="compose-details">
          <summary>
            <span>
              <b>
                {t('create.details')} <small>{t('create.optional')}</small>
              </b>
              <span data-compose-details-summary="">{t('create.detailsSummary')}</span>
            </span>
            <Icon name="chevron" />
          </summary>
          <div className="compose-details-body">
            <div className="metadata-fields">
              <div>
                <label htmlFor="storyCategory">{t('create.topic')} <span className="field-optional">{t('create.optional')}</span></label>
                <select
              id="storyCategory"
              value={category ?? ''}
              onChange={(event) => setCategory(event.target.value || null)}
            >
              <option value="">{t('create.topicNone')}</option>
              {(catalog?.categories ?? []).map((item) => (
                <option key={item.id ?? item.name} value={item.name}>
                  {item.name}
                </option>
              ))}
            </select>
              </div>
              <div>
                <label htmlFor="storyEmotion">{t('create.emotion')} <span className="field-optional">{t('create.optional')}</span></label>
                <select
                  id="storyEmotion"
                  value={emotions[0] ?? ''}
                  onChange={(event) => {
                    const value = event.target.value;
                    setEmotions((current) => (value ? [value, ...current.filter((item) => item !== value)].slice(0, MAX_EMOTIONS) : current.slice(1)));
                  }}
                >
                  <option value="">{t('create.emotionNone')}</option>
                  {(catalog?.emotions ?? []).map((item) => (
                    <option key={item.id ?? item.name} value={item.name}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="editor-grid">
              <div>
                <label htmlFor="storyKind">{t('create.kind.label')}</label>
                <select
              id="storyKind"
              value={continuation ? 'continuation' : 'new'}
              onChange={(event) => {
                setPublicationKind(event.target.value === 'continuation' ? 'continuation' : 'new');
                if (event.target.value === 'continuation' && format === 'card') setFormat('text');
              }}
            >
              <option value="new">{t('create.kind.new')}</option>
              <option value="continuation">{t('create.kind.continuation')}</option>
            </select>
              </div>
            </div>

            <div className="row-between compose-tools-row">
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {format !== 'audio' ? (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => fileInput.current?.click()}
                    disabled={uploading}
                  >
                    <Icon name="sparkle" /> {mediaName ? t('create.attachment.changeImage') : t('create.attachment.image')}
                  </button>
                ) : null}
                <button type="button" className="secondary" onClick={() => setShowOptions((value) => !value)}>
                  <Icon name="settings" /> {showOptions ? t('create.options.less') : t('create.options.more')}
                </button>
              </div>
              <span className="hint" style={{ margin: 0 }}>
                {visibility === 'PUBLIC'
                  ? t('create.visibility.public')
                  : visibility === 'FOLLOWERS'
                    ? t('create.visibility.followers')
                    : t('create.visibility.private')}
              </span>
            </div>
            <div className="compose-draft-action">
              <span>{t('create.draft.continueLater')}</span>
              <button type="button" className="ghost" onClick={() => void submit(false)}>
                {saving === 'draft' ? t('create.draft.saving') : t('create.draft.save')}
              </button>
            </div>
          </div>
        </details>
      )}

      {showOptions ? <div className="story-options">{options}</div> : null}

      {!minimal ? (
        <>
          <div className="tip compose-privacy-hint">
            <Icon name="shield" />
            <span>{t('create.privacy.tip')}</span>
          </div>
          <div className="editor-actions compose-publish-bar">
            <button className="secondary" type="button" onClick={() => setPreviewOpen(true)}>
              {t('create.preview')}
            </button>
            <button
              className="primary"
              type="button"
              onClick={() => void submit(true)}
            >
              {saving === 'publish'
                ? t('create.status.publishing')
                : format === 'card'
                  ? t('create.publish.card')
                  : format === 'audio'
                    ? t('create.publish.audio')
                    : t('create.publish.story')}
            </button>
          </div>
        </>
      ) : null}
      </div>

      {previewOpen ? (
        <div
          className="compose-preview-layer"
          role="dialog"
          aria-modal="true"
          aria-label={t('create.preview.dialogAria')}
          onClick={() => setPreviewOpen(false)}
        >
          <div className="modal compose-preview-modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-head">
              <div>
                <span className="micro-label">{t('create.previewKicker')}</span>
                <h2>{t('create.preview.title')}</h2>
                <p>{t('create.preview.copy')}</p>
              </div>
              <button className="close" type="button" onClick={() => setPreviewOpen(false)} aria-label={t('common.close')}>
                <Icon name="x" />
              </button>
            </div>

            {format === 'card' ? (
              <VisualStoryCard
                theme={cardTheme}
                title={title.trim() || t('create.card.titlePlaceholder')}
                text={content.trim() || t('create.preview.bodyPlaceholder')}
                mediaUrl={mediaUrl}
                category={category}
                author={t('common.you')}
              />
            ) : (
              <article className="compose-preview-story">
                <h2>{title.trim() || t('create.card.titlePlaceholder')}</h2>
                {format === 'audio' ? (
                  <>
                    <p>{transcript.trim() || t('create.preview.audioPlaceholder')}</p>
                    {audioUrl ? (
                      // eslint-disable-next-line jsx-a11y/media-has-caption
                      <audio controls src={audioUrl} className="post-audio" />
                    ) : (
                      <p className="hint">{t('create.preview.noAudio')}</p>
                    )}
                  </>
                ) : (
                  <>
                    <p>{content.trim() || t('create.preview.bodyPlaceholder')}</p>
                    {mediaUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={mediaUrl} alt="" className="post-media" />
                    ) : null}
                  </>
                )}
              </article>
            )}

            <div className="modal-actions">
              <button className="primary" type="button" onClick={() => setPreviewOpen(false)}>
                {t('create.preview.keepEditing')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
