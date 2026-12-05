'use client';

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { API_URL } from '@/lib/api';
import { ensureAccessToken, authFetch, tokenStorage } from '@/lib/auth';
import {
  checkNameAvailability,
  createCharacter,
  listInterests,
} from '@/lib/characters';
import { ANIMAL_AVATARS, AVATAR_PRESETS } from '@/lib/avatar';
import Icon from '@/components/wy/Icon';
import LanguageSwitcher from '@/components/wy/LanguageSwitcher';
import { consumeReturnTo } from '@/lib/returnTo';
import { useI18n } from '@/components/providers/I18nProvider';
import { taxonomyLabel } from '@/lib/i18n/taxonomy';

const NAME_MIN = 3;
const NAME_MAX = 30;
const MAX_INTERESTS = 8;
const NAME_PATTERN = new RegExp('^[\\p{L}\\p{N}][\\p{L}\\p{N} _.-]*$', 'u');
const AVATAR_NAMES = [
  'Aurora',
  'Océano',
  'Hoja',
  'Amanecer',
  'Órbita',
  'Onda',
  'Destello',
  'Luna',
  'Horizonte',
  'Sol',
  'Brisa',
  'Semilla',
];

function normalizeName(value: string) {
  return value.normalize('NFKC').replace(/\s+/g, ' ').trim();
}

type Translate = (key: string, vars?: Record<string, string | number>) => string;

function validateName(value: string, t: Translate) {
  const name = normalizeName(value);
  if (name.length < NAME_MIN) return t('onboarding.nameTooShort', { min: NAME_MIN });
  if (name.length > NAME_MAX) return t('onboarding.nameTooLong', { max: NAME_MAX });
  if (!NAME_PATTERN.test(name)) {
    return t('onboarding.nameInvalid');
  }
  return null;
}

type NameStatusState = 'idle' | 'checking' | 'available' | 'unavailable' | 'error';

export default function OnboardingPage() {
  const router = useRouter();
  const { t, language } = useI18n();
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [interests, setInterests] = useState<string[]>([]);
  const [catalog, setCatalog] = useState<string[]>([]);
  const [catalogError, setCatalogError] = useState('');
  const [nameStatus, setNameStatus] = useState<{ state: NameStatusState; message: string }>({
    state: 'idle',
    message: '',
  });

  useEffect(() => {
    let active = true;
    const verify = async () => {
      if (!(await ensureAccessToken())) {
        router.replace('/login');
        return;
      }

      try {
        const response = await authFetch(`${API_URL}/characters/me`);
        if (!active) return;
        if (response.status === 401) {
          tokenStorage.clear();
          router.replace('/login');
          return;
        }
        if (response.ok) {
          router.replace(consumeReturnTo('/feed'));
          return;
        }
        if (response.status === 404) {
          setReady(true);
          return;
        }
        setError(t('onboarding.accountCheckError'));
        setReady(true);
      } catch {
        if (active) {
          setError(t('onboarding.accountCheckError'));
          setReady(true);
        }
      }
    };

    void verify();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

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

  useEffect(() => {
    const invalid = validateName(name, t);
    if (invalid) {
      setNameStatus({ state: 'idle', message: invalid });
      return;
    }

    let cancelled = false;
    setNameStatus({ state: 'checking', message: t('onboarding.nameChecking') });
    const timer = window.setTimeout(() => {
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
  }, [name]);

  const interestOptions = useMemo(
    () => Array.from(new Set([...catalog, ...interests])).sort((a, b) => a.localeCompare(b, 'es')),
    [catalog, interests],
  );

  const toggleInterest = (topic: string) => {
    setInterests((prev) => {
      if (prev.includes(topic)) return prev.filter((item) => item !== topic);
      if (prev.length >= MAX_INTERESTS) return prev;
      return [...prev, topic];
    });
  };

  const goNext = () => {
    setError('');
    if (step === 0) {
      const invalid = validateName(name, t);
      if (invalid) {
        setError(invalid);
        return;
      }
      if (nameStatus.state === 'checking') {
        setError(t('onboarding.nameWait'));
        return;
      }
      if (nameStatus.state !== 'available' && nameStatus.state !== 'error') {
        setError(nameStatus.message || t('onboarding.nameChoose'));
        return;
      }
    }
    setStep((value) => Math.min(1, value + 1));
  };

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError('');

    const availability = await checkNameAvailability(name);
    if (availability.status !== 'ok' || !availability.data.available) {
      setError(
        availability.status === 'ok'
          ? availability.data.reason ?? t('onboarding.nameTaken')
          : availability.message,
      );
      setBusy(false);
      setStep(0);
      return;
    }

    const created = await createCharacter({
      name: normalizeName(name),
      interests,
      avatarUrl: avatarUrl ?? undefined,
      privacySettings: {
        profileVisibility: 'PUBLIC',
        showAvatar: true,
        showBio: true,
        showFollowing: false,
      },
    });

    if (created.status !== 'ok') {
      setError(created.message);
      setBusy(false);
      return;
    }

    router.replace(consumeReturnTo('/feed'));
    router.refresh();
  };


  return (
    <div className="wy">
      <div className="auth-lang"><LanguageSwitcher compact /></div>
      <section className="onboarding-stage">
        <button
          className="auth-brand onboarding-brand"
          type="button"
          onClick={() => router.push('/login')}
          aria-label={t('onboarding.backToCover')}
        >
          <span className="brand-crop" />
        </button>
        <div className="onboarding-card card">
          <div className="step-line" aria-label={t('onboarding.stepAria', { step: step + 2 })}>
            {[0, 1, 2].map((index) => (
              <Fragment key={index}>
                {index > 0 ? (
                  <i className={index <= step + 1 ? 'done' : undefined} />
                ) : null}
                <span
                  className={
                    index < step + 1 ? 'done' : index === step + 1 ? 'active' : undefined
                  }
                >
                  {index < step + 1 ? <Icon name="check" /> : index + 1}
                </span>
              </Fragment>
            ))}
          </div>

          {!ready ? <p className="muted small">{t('onboarding.checkingAccount')}</p> : null}
          {error ? (
            <p className="auth-error" role="alert">
              {error}
            </p>
          ) : null}

          {ready && step === 0 ? (
            <>
              <span className="auth-kicker">{t('onboarding.step2.kicker')}</span>
              <h1>{t('onboarding.step2.title')}</h1>
              <p>{t('onboarding.step2.subtitle')}</p>

              <label htmlFor="aliasName">{t('onboarding.step2.nameLabel')}</label>
              <div className="alias-field">
                <span>@</span>
                <input
                  id="aliasName"
                  value={name}
                  maxLength={NAME_MAX}
                  placeholder={t('onboarding.step2.namePlaceholder')}
                  onChange={(event) => setName(event.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
              <p className={`availability ${nameStatus.state}`} role="status" aria-live="polite">
                {nameStatus.message}
              </p>

              <label>{t('onboarding.step2.avatarLabel')}</label>
              <p className="avatar-help">
                {t('onboarding.step2.avatarHelp')}
              </p>
              <div
                className="avatar-picker avatar-gallery"
                role="group"
                aria-label={t('onboarding.step2.peopleAria')}
              >
                {AVATAR_PRESETS.map((url, index) => (
                  <button
                    key={url}
                    type="button"
                    className={`alias-avatar${avatarUrl === url ? ' selected' : ''}`}
                    aria-pressed={avatarUrl === url}
                    onClick={() => setAvatarUrl((current) => (current === url ? null : url))}
                  >
                    <span className="avatar avatar-illustrated">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={url} alt="" width={96} height={96} loading="lazy" decoding="async" />
                    </span>
                    <small>
                      {AVATAR_NAMES[index] ??
                        t('onboarding.step2.avatarFallback', { index: index + 1 })}
                    </small>
                  </button>
                ))}
              </div>

              <label>{t('onboarding.step2.animalLabel')}</label>
              <div
                className="avatar-picker avatar-gallery"
                role="group"
                aria-label={t('onboarding.step2.animalsAria')}
              >
                {ANIMAL_AVATARS.map((item) => (
                  <button
                    key={item.url}
                    type="button"
                    className={`alias-avatar${avatarUrl === item.url ? ' selected' : ''}`}
                    aria-pressed={avatarUrl === item.url}
                    onClick={() => setAvatarUrl((current) => (current === item.url ? null : item.url))}
                  >
                    <span className="avatar avatar-illustrated">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={item.url} alt="" width={96} height={96} loading="lazy" decoding="async" />
                    </span>
                    <small>{item.label}</small>
                  </button>
                ))}
              </div>

              <div className="privacy-explainer">
                <Icon name="shield" />
                <div>
                  <b>{t('onboarding.step2.privacyTitle')}</b>
                  <span>{t('onboarding.step2.privacyCopy')}</span>
                </div>
              </div>

              <button className="primary auth-submit" type="button" onClick={goNext}>
                {t('onboarding.continue')}
              </button>
            </>
          ) : null}

          {ready && step === 1 ? (
            <>
              <span className="auth-kicker">{t('onboarding.step3.kicker')}</span>
              <h1>{t('onboarding.step3.title')}</h1>
              <p>{t('onboarding.step3.subtitle')}</p>
              <label>{t('onboarding.step3.topicsLabel')}</label>
              {catalogError ? (
                <p className="hint">
                  {catalogError}{' '}
                  <button className="text-link" type="button" onClick={() => void loadCatalog()}>
                    {t('common.retry')}
                  </button>
                </p>
              ) : null}
              <div className="topic-picker" role="group" aria-label={t('onboarding.step3.topicsAria')}>
                {interestOptions.length === 0 ? (
                  <p className="hint">{t('onboarding.step3.loadingTopics')}</p>
                ) : (
                  interestOptions.map((topic) => {
                    const selected = interests.includes(topic);
                    const blocked = !selected && interests.length >= MAX_INTERESTS;
                    return (
                      <button
                        key={topic}
                        type="button"
                        className={`topic-choice ${selected ? 'selected' : ''}`.trim()}
                        aria-pressed={selected}
                        disabled={blocked}
                        onClick={() => toggleInterest(topic)}
                      >
                        {taxonomyLabel(language, 'interest', topic)}
                      </button>
                    );
                  })
                )}
              </div>
              <span className="char-count">
                {t('onboarding.step3.selected', {
                  selected: interests.length,
                  max: MAX_INTERESTS,
                })}
              </span>

              <div className="onboarding-settings">
                <label>
                  <span>
                    <b>{t('onboarding.step3.notifTitle')}</b>
                    <small>{t('onboarding.step3.notifCopy')}</small>
                  </span>
                  <input type="checkbox" defaultChecked />
                </label>
                <label>
                  <span>
                    <b>{t('onboarding.step3.weeklyTitle')}</b>
                    <small>{t('onboarding.step3.weeklyCopy')}</small>
                  </span>
                  <input type="checkbox" defaultChecked />
                </label>
              </div>

              <div className="community-promise">
                <span>
                  <Icon name="heart" />
                </span>
                <p>
                  <b>{t('onboarding.step3.promiseTitle')}</b>{' '}
                  {t('onboarding.step3.promiseCopy')}
                </p>
              </div>

              <button
                className="primary auth-submit"
                type="button"
                onClick={() => void submit()}
                disabled={busy}
              >
                {busy ? t('onboarding.step3.creating') : t('onboarding.step3.enter')}
              </button>
            </>
          ) : null}
        </div>
      </section>
    </div>
  );
}
