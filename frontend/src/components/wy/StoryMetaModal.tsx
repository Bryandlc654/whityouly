'use client';

import { useEffect, useMemo, useState } from 'react';
import Icon from './Icon';
import StoryTaxonomyFields from './StoryTaxonomyFields';
import { useI18n } from '@/components/providers/I18nProvider';
import { localeFor } from '@/lib/i18n/format';
import type { Language } from '@/lib/i18n/messages';
import { fetchTaxonomy, type TaxonomyCatalog } from '@/lib/taxonomy';
import { updateStory, type MyStory, type StoryVisibility } from '@/lib/stories';
import { COUNTRIES, LANGUAGES } from '@/lib/locales';
import { VISUAL_CARD_THEMES, type VisualCardTheme } from '@/lib/visualCards';

const TITLE_MAX = 120;
const MAX_EMOTIONS = 5;
const MAX_TAGS = 10;

export interface EditableStory {
  id: string;
  title: string;
  visibility: StoryVisibility;
  categories: string[];
  emotions: { name: string; colorHex: string | null }[];
  tags: string[];
  language: string;
  countryCode: string | null;
  visualCardTheme: VisualCardTheme | null;
  contentWarning: string | null;
  musicLabel: string | null;
  externalShare: boolean;
  guestReadable: boolean;
}

interface Props {
  story: EditableStory;
  onClose: () => void;
  onSaved: (story: MyStory) => void;
}

function regionNameFormatter(language: Language) {
  try {
    return new Intl.DisplayNames([localeFor(language)], { type: 'region' });
  } catch {
    return null;
  }
}

export default function StoryMetaModal({ story, onClose, onSaved }: Props) {
  const { t, language: uiLanguage } = useI18n();
  const [catalog, setCatalog] = useState<TaxonomyCatalog | null>(null);
  const [title, setTitle] = useState(story.title);
  const [visibility, setVisibility] = useState<StoryVisibility>(story.visibility);
  const [category, setCategory] = useState<string | null>(story.categories[0] ?? null);
  const [emotions, setEmotions] = useState<string[]>(story.emotions.map((emotion) => emotion.name));
  const [tags, setTags] = useState<string[]>(story.tags);
  const [language, setLanguage] = useState(story.language);
  const [countryCode, setCountryCode] = useState(story.countryCode ?? '');
  const [cardTheme, setCardTheme] = useState<VisualCardTheme | null>(
    story.visualCardTheme,
  );
  const [contentWarning, setContentWarning] = useState(story.contentWarning ?? '');
  const [musicLabel, setMusicLabel] = useState(story.musicLabel ?? '');
  const [externalShare, setExternalShare] = useState(story.externalShare !== false);
  const [guestReadable, setGuestReadable] = useState(story.guestReadable !== false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const regionNames = useMemo(() => regionNameFormatter(uiLanguage), [uiLanguage]);

  useEffect(() => {
    let active = true;
    void fetchTaxonomy().then((result) => {
      if (active && result.status === 'ok') setCatalog(result.data);
    });
    return () => {
      active = false;
    };
  }, []);

  // Cerrar con Escape, como el resto de modales de la app.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const canSubmit = title.trim().length >= 3 && !saving;

  async function submit() {
    if (!canSubmit) return;
    setSaving(true);
    setError('');

    const result = await updateStory(story.id, {
      title: title.trim(),
      language,
      countryCode: countryCode || null,
      visibility,
      visualCardTheme: cardTheme,
      contentWarning: contentWarning.trim() || null,
      musicLabel: musicLabel.trim() || null,
      externalShare,
      guestReadable,
      categories: category ? [category] : [],
      emotions,
      tags,
    });

    setSaving(false);

    if (result.status === 'ok') {
      onSaved(result.data);
      return;
    }

    setError(result.message);
  }

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label={t('storyEdit.aria')}>
      <div className="modal-head">
        <div>
          <h2>{t('storyEdit.title')}</h2>
          <p>{t('storyEdit.subtitle')}</p>
        </div>
        <button className="close" type="button" onClick={onClose} aria-label={t('common.close')}>
          <Icon name="x" />
        </button>
      </div>

      {error ? (
        <p className="auth-error" role="alert" style={{ marginTop: 14 }}>
          {error}
        </p>
      ) : null}

      <label className="field-label" style={{ marginTop: 14 }}>
        {t('create.titleLabel')}
        <input
          className="field"
          type="text"
          value={title}
          maxLength={TITLE_MAX}
          onChange={(event) => setTitle(event.target.value)}
        />
      </label>

      <div className="story-card-picker">
        <div className="story-card-picker-head">
          <div>
            <b>{t('storyEdit.formatTitle')}</b>
            <span className="hint">{t('storyEdit.formatHint')}</span>
          </div>
          <div className="segmented">
            <button
              type="button"
              className={!cardTheme ? 'active' : undefined}
              aria-pressed={!cardTheme}
              onClick={() => setCardTheme(null)}
            >
              {t('storyEdit.formatStory')}
            </button>
            <button
              type="button"
              className={cardTheme ? 'active' : undefined}
              aria-pressed={Boolean(cardTheme)}
              onClick={() => setCardTheme((value) => value ?? 'lavender')}
            >
              {t('storyEdit.formatCard')}
            </button>
          </div>
        </div>
        {cardTheme ? (
          <div className="story-card-themes" role="group" aria-label={t('storyEdit.cardThemeAria')}>
            {VISUAL_CARD_THEMES.map((theme) => (
              <button
                key={theme.id}
                type="button"
                className={`story-card-theme theme-${theme.id}${
                  cardTheme === theme.id ? ' active' : ''
                }`}
                aria-pressed={cardTheme === theme.id}
                title={t(`storyEdit.theme.${theme.id}.hint`)}
                onClick={() => setCardTheme(theme.id)}
              >
                <span aria-hidden />
                {t(`storyEdit.theme.${theme.id}`)}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="compose-advanced-settings">
        <label className="field-label" htmlFor="metaStoryWarning">
          {t('create.warning.title')} <span>{t('create.optional')}</span>
          <select
            id="metaStoryWarning"
            value={contentWarning}
            onChange={(event) => setContentWarning(event.target.value)}
          >
            <option value="">{t('storyEdit.noWarning')}</option>
            <option value="Duelo">{t('storyEdit.warning.duel')}</option>
            <option value="Violencia">{t('storyEdit.warning.violence')}</option>
            <option value="Autolesión">{t('storyEdit.warning.selfHarm')}</option>
            <option value="Tema difícil">{t('storyEdit.warning.hard')}</option>
          </select>
        </label>
        <label className="field-label" htmlFor="metaStoryMusic">
          {t('storyEdit.music')} <span>{t('create.optional')}</span>
          <input
            id="metaStoryMusic"
            className="field"
            value={musicLabel}
            maxLength={120}
            placeholder={t('storyEdit.musicPlaceholder')}
            onChange={(event) => setMusicLabel(event.target.value)}
          />
        </label>
        <label className="compose-toggle">
          <span>
            <b>{t('create.privacy.externalShare')}</b>
            <small>{t('storyEdit.externalShareHint')}</small>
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
            <small>{t('storyEdit.guestReadHint')}</small>
          </span>
          <input
            type="checkbox"
            checked={guestReadable}
            disabled={!externalShare}
            onChange={(event) => setGuestReadable(event.target.checked)}
          />
        </label>
      </div>

      <div className="story-locale-fields">
        <label className="field-label" htmlFor="metaStoryLanguage">
          {t('create.language.label')}
          <select id="metaStoryLanguage" value={language} onChange={(event) => setLanguage(event.target.value)}>
            {LANGUAGES.map((item) => (
              <option key={item.code} value={item.code}>{item.label}</option>
            ))}
          </select>
        </label>
        <label className="field-label" htmlFor="metaStoryCountry">
          {t('storyEdit.country')} <span>{t('create.optional')}</span>
          <select id="metaStoryCountry" value={countryCode} onChange={(event) => setCountryCode(event.target.value)}>
            <option value="">{t('storyEdit.noCountry')}</option>
            {COUNTRIES.map((item) => (
              <option key={item.code} value={item.code}>
                {regionNames?.of(item.code) ?? item.label}
              </option>
            ))}
          </select>
        </label>
      </div>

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

      <div className="modal-actions">
        <button className="ghost" type="button" onClick={onClose} disabled={saving}>
          {t('common.cancel')}
        </button>
        <button
          className="primary"
          type="button"
          style={{ padding: '11px 17px' }}
          onClick={() => void submit()}
          disabled={!canSubmit}
        >
          {saving ? t('storyEdit.saving') : t('common.saveChanges')}
        </button>
      </div>
    </div>
  );
}
