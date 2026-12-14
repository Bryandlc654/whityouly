'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Avatar from '@/components/wy/Avatar';
import AvatarCreator from '@/components/profile/AvatarCreator';
import CatalogAvatarImage from '@/components/wy/CatalogAvatarImage';
import Icon from '@/components/wy/Icon';
import { ANIMAL_AVATARS, AVATAR_PEOPLE, isAvatarCatalogUrl } from '@/lib/avatar';
import {
  avatarConfigToUrl,
  DEFAULT_AVATAR_CONFIG,
  parseAvatarConfigFromUrl,
  randomAvatarConfig,
  type AvatarConfig,
} from '@/lib/avatar-creator';
import { checkNameAvailability, listInterests, type OwnerCharacter } from '@/lib/characters';
import type { PrivacySettings } from '@/components/feed/types';
import { useI18n } from '@/components/providers/I18nProvider';
import { taxonomyLabel } from '@/lib/i18n/taxonomy';

const NAME_MIN = 3;
const NAME_MAX = 30;
const TAGLINE_MAX = 120;
const BIO_MAX = 500;
const MAX_INTERESTS = 8;
// Se construye en tiempo de ejecución para no depender del `target` de TS al
// analizar literales con el flag `u`. El servidor vuelve a validar el patrón.
const NAME_PATTERN = new RegExp('^[\\p{L}\\p{N}][\\p{L}\\p{N} _.-]*$', 'u');

const DEFAULT_PRIVACY: PrivacySettings = {
  profileVisibility: 'PUBLIC',
  showAvatar: true,
  showBio: true,
  showFollowing: false,
};

export interface ProfileEditorValues {
  name: string;
  tagline: string;
  bio: string;
  interests: string[];
  privacySettings: PrivacySettings;
  avatarFile: File | null;
  removeAvatar: boolean;
  selectedAvatarUrl: string | null;
}

interface Props {
  mode: 'create' | 'edit';
  initial?: OwnerCharacter | null;
  submitLabel: string;
  busy: boolean;
  error?: string;
  notice?: string;
  onSubmit: (values: ProfileEditorValues) => void;
  onCancel?: () => void;
}

type NameStatusState = 'idle' | 'checking' | 'available' | 'unavailable' | 'error';

interface NameStatus {
  state: NameStatusState;
  message: string;
}

function normalizeName(value: string) {
  return value.normalize('NFKC').replace(/\s+/g, ' ').trim();
}

type Translate = (key: string, vars?: Record<string, string | number>) => string;

function validateName(value: string, t: Translate): string | null {
  const name = normalizeName(value);

  if (name.length < NAME_MIN) {
    return t('onboarding.nameTooShort', { min: NAME_MIN });
  }
  if (name.length > NAME_MAX) {
    return t('onboarding.nameTooLong', { max: NAME_MAX });
  }
  if (!NAME_PATTERN.test(name)) {
    return t('onboarding.nameInvalid');
  }
  return null;
}

function initialsOf(name: string) {
  const normalized = normalizeName(name);
  return normalized ? normalized.slice(0, 2).toUpperCase() : '?';
}

export default function ProfileEditor({
  mode,
  initial,
  submitLabel,
  busy,
  error,
  notice,
  onSubmit,
  onCancel,
}: Props) {
  const { t, language } = useI18n();
  const [name, setName] = useState(initial?.name ?? '');
  const [tagline, setTagline] = useState(initial?.tagline ?? '');
  const [bio, setBio] = useState(initial?.bio ?? '');
  const [interests, setInterests] = useState<string[]>(initial?.interests ?? []);
  const [privacy, setPrivacy] = useState<PrivacySettings>(
    initial?.privacySettings ?? DEFAULT_PRIVACY,
  );

  const [catalog, setCatalog] = useState<string[]>([]);
  const [catalogError, setCatalogError] = useState('');
  const [nameStatus, setNameStatus] = useState<NameStatus>({
    state: 'idle',
    message: '',
  });
  const [localError, setLocalError] = useState('');

  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(initial?.avatarUrl ?? null);
  const [selectedAvatarUrl, setSelectedAvatarUrl] = useState<string | null>(
    isAvatarCatalogUrl(initial?.avatarUrl) ? initial!.avatarUrl! : null,
  );
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [creatorOpen, setCreatorOpen] = useState(false);
  const [avatarPanelOpen, setAvatarPanelOpen] = useState(mode === 'create');
  const [creatorConfig, setCreatorConfig] = useState<AvatarConfig>(
    () => parseAvatarConfigFromUrl(initial?.avatarUrl) ?? DEFAULT_AVATAR_CONFIG,
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  const loadCatalog = useCallback(async () => {
    const result = await listInterests();

    if (result.status === 'ok') {
      setCatalog(result.data);
      setCatalogError('');
      return;
    }

    setCatalogError(result.message);
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  useEffect(
    () => () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    },
    [],
  );

  // Disponibilidad del seudónimo: se consulta con retardo para no golpear la API
  // en cada pulsación. El servidor vuelve a comprobarlo al crear el personaje.
  useEffect(() => {
    if (mode !== 'create') return;

    const invalid = validateName(name, t);
    if (invalid) {
      setNameStatus({ state: 'idle', message: invalid });
      return;
    }

    let cancelled = false;
    setNameStatus({ state: 'checking', message: t('onboarding.nameChecking') });

    const timer = setTimeout(() => {
      void checkNameAvailability(name).then((result) => {
        if (cancelled) return;

        if (result.status !== 'ok') {
          setNameStatus({ state: 'error', message: result.message });
          return;
        }

        setNameStatus(
          result.data.available
            ? { state: 'available', message: t('onboarding.nameAvailable') }
            : {
                state: 'unavailable',
                message: result.data.reason ?? t('onboarding.nameTaken'),
              },
        );
      });
    }, 450);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, mode]);

  const interestOptions = useMemo(() => {
    const unique = new Set<string>([
      ...catalog,
      ...interests,
      ...(initial?.interests ?? []),
    ]);

    return Array.from(unique).sort((a, b) => a.localeCompare(b, 'es'));
  }, [catalog, interests, initial]);

  const toggleInterest = (topic: string) => {
    setInterests((prev) => {
      if (prev.includes(topic)) {
        return prev.filter((item) => item !== topic);
      }
      if (prev.length >= MAX_INTERESTS) {
        return prev;
      }
      return [...prev, topic];
    });
  };

  const choosePreset = (url: string) => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    if (fileInputRef.current) fileInputRef.current.value = '';

    setAvatarFile(null);
    setSelectedAvatarUrl(url);
    setAvatarPreview(url);
    setRemoveAvatar(false);
    setCreatorOpen(false);
    setLocalError('');
  };

  const clearAvatar = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }

    if (avatarFile) {
      // Se descarta la selección nueva y se vuelve al avatar ya guardado.
      setAvatarFile(null);
      setAvatarPreview(initial?.avatarUrl ?? null);
      setSelectedAvatarUrl(
        isAvatarCatalogUrl(initial?.avatarUrl) ? initial!.avatarUrl! : null,
      );
      setRemoveAvatar(false);
      return;
    }

    setAvatarPreview(null);
    setSelectedAvatarUrl(null);
    setRemoveAvatar(Boolean(initial?.avatarUrl));
    setCreatorOpen(false);
  };

  const openCreator = () => {
    setCreatorConfig(parseAvatarConfigFromUrl(selectedAvatarUrl) ?? DEFAULT_AVATAR_CONFIG);
    setCreatorOpen(true);
    setLocalError('');
  };

  const applyCreator = () => {
    const url = avatarConfigToUrl(creatorConfig);
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    if (fileInputRef.current) fileInputRef.current.value = '';

    setAvatarFile(null);
    setSelectedAvatarUrl(url);
    setAvatarPreview(url);
    setRemoveAvatar(false);
    setCreatorOpen(false);
    setLocalError('');
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setLocalError('');

    if (mode === 'create') {
      const nameError = validateName(name, t);
      if (nameError) {
        setLocalError(nameError);
        return;
      }

      if (nameStatus.state === 'checking') {
        setLocalError(t('onboarding.nameWait'));
        return;
      }

      if (nameStatus.state !== 'available' && nameStatus.state !== 'error') {
        setLocalError(nameStatus.message || t('onboarding.nameChoose'));
        return;
      }
    }

    if (bio.length > BIO_MAX) {
      setLocalError(t('profile.bioTooLong', { max: BIO_MAX }));
      return;
    }

    const cleanTagline = tagline.trim();
    const cleanBio = bio.trim();

    onSubmit({
      name: normalizeName(name),
      tagline: cleanTagline,
      bio: cleanBio,
      interests,
      privacySettings: privacy,
      avatarFile,
      removeAvatar,
      selectedAvatarUrl,
    });
  };

  const combinedError = localError || error || '';

  return (
    <form className="editor card profile-editor" onSubmit={submit} noValidate>
      {combinedError ? (
        <p className="auth-error" role="alert" style={{ marginTop: 0 }}>
          {combinedError}
        </p>
      ) : null}

      {notice ? (
        <p className="auth-success" role="status" style={{ marginTop: 0 }}>
          {notice}
        </p>
      ) : null}

      <div className="profile-avatar-editor">
        <Avatar
          initials={initialsOf(name)}
          avatarUrl={avatarPreview}
          size="lg"
          alt={t('profile.avatar.previewAlt')}
        />
        <button
          type="button"
          className="secondary"
          onClick={() => setAvatarPanelOpen((value) => !value)}
          aria-expanded={avatarPanelOpen}
          disabled={busy}
        >
          {t('profile.avatar.change')}
        </button>
      </div>

      {avatarPanelOpen ? (
      <div className="avatar-change-panel">
        <div className="profile-avatar-actions">
          <button
            className="primary"
            type="button"
            onClick={openCreator}
            disabled={busy}
            aria-expanded={creatorOpen}
          >
            <Icon name="sparkle" /> {t('profile.avatar.create')}
          </button>
          {avatarPreview ? (
            <button className="ghost" type="button" onClick={clearAvatar} disabled={busy}>
              {t('profile.avatar.remove')}
            </button>
          ) : null}
          <p className="hint" style={{ margin: '6px 0 0' }}>
            {t('profile.avatar.hint')}
          </p>
        </div>

      {creatorOpen ? (
        <AvatarCreator
          config={creatorConfig}
          busy={busy}
          onChange={setCreatorConfig}
          onApply={applyCreator}
          onCancel={() => setCreatorOpen(false)}
          onRandomize={() => setCreatorConfig(randomAvatarConfig())}
        />
      ) : null}

      <label>{t('profile.avatar.people')}</label>
      <div className="avatar-presets" role="group" aria-label={t('profile.avatar.people')}>
        {AVATAR_PEOPLE.map((item) => {
          const label = t(item.labelKey);
          return (
            <button
              key={item.url}
              type="button"
              className={`avatar-preset${selectedAvatarUrl === item.url ? ' active' : ''}`}
              aria-pressed={selectedAvatarUrl === item.url}
              aria-label={t('profile.avatar.choosePreset', { name: label })}
              title={label}
              onClick={() => choosePreset(item.url)}
              disabled={busy}
            >
              <CatalogAvatarImage src={item.url} label={label} width={48} height={48} />
            </button>
          );
        })}
      </div>

      <label>{t('profile.avatar.animals')}</label>
      <div className="avatar-presets" role="group" aria-label={t('profile.avatar.animals')}>
        {ANIMAL_AVATARS.map((item) => {
          const label = t(item.labelKey);
          return (
            <button
              key={item.url}
              type="button"
              className={`avatar-preset${selectedAvatarUrl === item.url ? ' active' : ''}`}
              aria-pressed={selectedAvatarUrl === item.url}
              aria-label={t('profile.avatar.chooseAnimal', { name: label })}
              title={label}
              onClick={() => choosePreset(item.url)}
              disabled={busy}
            >
              <CatalogAvatarImage src={item.url} label={label} width={48} height={48} />
            </button>
          );
        })}
      </div>
      </div>
      ) : null}

      <label htmlFor="profile-name">{t('profile.name')}</label>
      <input
        id="profile-name"
        value={name}
        onChange={(event) => setName(event.target.value)}
        maxLength={NAME_MAX}
        disabled={mode === 'edit' || busy}
        autoComplete="off"
        spellCheck={false}
        aria-describedby="profile-name-status"
        className={mode === 'edit' ? 'is-locked' : undefined}
      />
      {mode === 'create' ? (
      <p
        id="profile-name-status"
        className={`profile-name-status ${nameStatus.state}`}
        role="status"
        aria-live="polite"
      >
        {nameStatus.message}
      </p>
      ) : null}

      <label htmlFor="profile-bio">{t('profile.bio')}</label>
      <textarea
        id="profile-bio"
        value={bio}
        onChange={(event) => setBio(event.target.value)}
        maxLength={BIO_MAX}
        placeholder={t('profile.bioPlaceholder')}
        disabled={busy}
      />

      <label>{t('profile.interests.title')}</label>
      {catalogError ? (
        <p className="hint" style={{ margin: '0 0 8px' }}>
          {catalogError}{' '}
          <button className="text-link" type="button" onClick={() => void loadCatalog()}>
            {t('common.retry')}
          </button>
        </p>
      ) : null}
      <div className="profile-interests" role="group" aria-label={t('onboarding.step3.topicsAria')}>
        {interestOptions.length === 0 ? (
          <p className="hint" style={{ margin: 0 }}>
            {t('onboarding.step3.loadingTopics')}
          </p>
        ) : (
          interestOptions.map((topic) => {
            const selected = interests.includes(topic);
            const blocked = !selected && interests.length >= MAX_INTERESTS;

            return (
              <button
                key={topic}
                type="button"
                className={`filter-pill ${selected ? 'active' : ''}`.trim()}
                aria-pressed={selected}
                disabled={busy || blocked}
                onClick={() => toggleInterest(topic)}
              >
                {taxonomyLabel(language, 'interest', topic)}
              </button>
            );
          })
        )}
      </div>

      <label className="profile-visibility">
        <input
          type="checkbox"
          checked={privacy.showFollowing}
          onChange={(event) => setPrivacy((prev) => ({ ...prev, showFollowing: event.target.checked }))}
          disabled={busy}
        />
        <span>{t('profile.privacy.showFollowing')}</span>
      </label>

      <details className="publish-options profile-more-options">
        <summary>{t('profile.moreOptions')}</summary>
      <label htmlFor="profile-tagline">{t('profile.tagline')}</label>
      <input
        id="profile-tagline"
        value={tagline}
        onChange={(event) => setTagline(event.target.value)}
        maxLength={TAGLINE_MAX}
        placeholder={t('profile.taglinePlaceholder')}
        disabled={busy}
      />
      <span className="char-count">
        {tagline.length}/{TAGLINE_MAX}
      </span>

      <label>{t('profile.visibility.title')}</label>
      <div className="segmented">
        <button
          type="button"
          className={privacy.profileVisibility === 'PUBLIC' ? 'active' : undefined}
          aria-pressed={privacy.profileVisibility === 'PUBLIC'}
          onClick={() => setPrivacy((prev) => ({ ...prev, profileVisibility: 'PUBLIC' }))}
          disabled={busy}
        >
          {t('common.public')}
        </button>
        <button
          type="button"
          className={privacy.profileVisibility === 'PRIVATE' ? 'active' : undefined}
          aria-pressed={privacy.profileVisibility === 'PRIVATE'}
          onClick={() => setPrivacy((prev) => ({ ...prev, profileVisibility: 'PRIVATE' }))}
          disabled={busy}
        >
          {t('common.private')}
        </button>
      </div>
      <p className="hint" style={{ margin: '6px 0 0' }}>
        {t('profile.visibility.hint')}
      </p>

      <label>{t('profile.shows.title')}</label>
      <div className="settings-list">
        <label className="settings-row">
          <span>
            <Icon name="user" />
          </span>
          <span>
            <b>{t('profile.shows.avatar')}</b>
            <small>{t('profile.shows.avatarHint')}</small>
          </span>
          <span>
            <input
              type="checkbox"
              checked={privacy.showAvatar}
              onChange={(event) =>
                setPrivacy((prev) => ({ ...prev, showAvatar: event.target.checked }))
              }
              disabled={busy}
            />
          </span>
        </label>

        <label className="settings-row">
          <span>
            <Icon name="book" />
          </span>
          <span>
            <b>{t('profile.shows.bio')}</b>
            <small>{t('profile.shows.bioHint')}</small>
          </span>
          <span>
            <input
              type="checkbox"
              checked={privacy.showBio}
              onChange={(event) =>
                setPrivacy((prev) => ({ ...prev, showBio: event.target.checked }))
              }
              disabled={busy}
            />
          </span>
        </label>

      </div>

      </details>

      {mode === 'create' ? <p className="hint">{t('profile.editLater')}</p> : null}
      <div className="editor-actions">
          {onCancel ? (
            <button className="ghost" type="button" onClick={onCancel} disabled={busy}>
              {t('common.cancel')}
            </button>
          ) : null}
          <button
            className="primary"
            type="submit"
            disabled={
              busy ||
              (mode === 'create' &&
                nameStatus.state !== 'available' &&
                nameStatus.state !== 'error')
            }
          >
            {busy ? t('profile.saving') : submitLabel}
          </button>
      </div>
    </form>
  );
}
