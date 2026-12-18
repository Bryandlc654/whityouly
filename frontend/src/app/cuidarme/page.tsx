'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { API_URL } from '@/lib/api';
import { ensureAccessToken, authFetch, logout as endSession, tokenStorage } from '@/lib/auth';
import type { CharacterSummary } from '@/components/feed/types';
import Icon from '@/components/wy/Icon';
import MiEspacioNav from '@/components/wy/MiEspacioNav';
import Guide58Modal from '@/components/wy/Guide58Modal';
import type { IconName } from '@/components/wy/icons';
import RightRail from '@/components/wy/RightRail';
import GuestPreview from '@/components/wy/GuestPreview';
import WyFrame, { type WyRoute } from '@/components/wy/Shell';
import { Sheet, type SheetRow } from '@/components/wy/Overlays';
import { MOOD_EMOJI } from '@/components/wy/MoodModal';
import { listEmotionalLogs } from '@/lib/emotionalMap';
import {
  createCareActivity,
  listCareActivities,
  updateCareActivity,
  type CareActivity,
  type CareActivityStatus,
  type CareActivityType,
  type CareOutcome,
} from '@/lib/careActivities';
import PageSkeleton from '@/components/wy/PageSkeleton';
import { useI18n } from '@/components/providers/I18nProvider';

type View = 'library' | 'calm' | 'thoughts' | 'small' | 'vent' | 'company' | 'distract';
type BreathStage = 'intro' | 'running' | 'done';
type Translate = (key: string, vars?: Record<string, string | number>) => string;

interface LatestMood {
  name: string;
  intensity: number;
}

interface Completion {
  id: string;
  awarded: boolean;
  reflectionSaved: boolean;
}

interface BreathState {
  stage: BreathStage;
  remaining: number;
  phase: number;
  phaseRemaining: number;
  paused: boolean;
  calmBefore: number;
  effect: CareOutcome | null;
}

interface UnravelAnswers {
  origin: string;
  need: string;
  action: string;
}

interface SmallState {
  action: string;
  plannedId: string | null;
  completed: boolean;
  awarded: boolean;
}

interface UnravelStep {
  key: keyof UnravelAnswers;
  titleKey: string;
  copyKey: string;
  choices: { icon: IconName; value: string; labelKey: string }[];
}

const BREATH_PHASES = [
  { key: 'inhale', labelKey: 'care.breath.phase.inhale', cueKey: 'care.breath.phase.inhaleCue', seconds: 4 },
  { key: 'hold', labelKey: 'care.breath.phase.hold', cueKey: 'care.breath.phase.holdCue', seconds: 2 },
  { key: 'exhale', labelKey: 'care.breath.phase.exhale', cueKey: 'care.breath.phase.exhaleCue', seconds: 6 },
] as const;

const UNRAVEL_STEPS: UnravelStep[] = [
  {
    key: 'origin',
    titleKey: 'care.unravel.origin.title',
    copyKey: 'care.unravel.origin.copy',
    choices: [
      { icon: 'book', value: 'Trabajo o estudios', labelKey: 'care.unravel.origin.work' },
      { icon: 'heart', value: 'Relaciones', labelKey: 'care.unravel.origin.relationships' },
      { icon: 'users', value: 'Familia', labelKey: 'care.unravel.origin.family' },
      { icon: 'pulse', value: 'Mi cuerpo o salud', labelKey: 'care.unravel.origin.body' },
      { icon: 'sparkle', value: 'Algo que recordé', labelKey: 'care.unravel.origin.memory' },
      { icon: 'help', value: 'No lo tengo claro', labelKey: 'care.unravel.origin.unsure' },
    ],
  },
  {
    key: 'need',
    titleKey: 'care.unravel.need.title',
    copyKey: 'care.unravel.need.copy',
    choices: [
      { icon: 'users', value: 'Ser escuchado', labelKey: 'care.unravel.need.heard' },
      { icon: 'sparkle', value: 'Calmar mi mente', labelKey: 'care.unravel.need.calm' },
      { icon: 'book', value: 'Ordenar ideas', labelKey: 'care.unravel.need.order' },
      { icon: 'heart', value: 'Sentir compañía', labelKey: 'care.unravel.need.company' },
      { icon: 'pause', value: 'Descansar', labelKey: 'care.unravel.need.rest' },
      { icon: 'check', value: 'Dar un paso pequeño', labelKey: 'care.unravel.need.step' },
    ],
  },
  {
    key: 'action',
    titleKey: 'care.unravel.action.title',
    copyKey: 'care.unravel.action.copy',
    choices: [
      { icon: 'edit', value: 'Escribir dos líneas en privado', labelKey: 'care.unravel.action.write' },
      { icon: 'pulse', value: 'Tomar agua y respirar sin prisa', labelKey: 'care.unravel.action.water' },
      { icon: 'message', value: 'Hablar con alguien de confianza', labelKey: 'care.unravel.action.talk' },
      { icon: 'pause', value: 'Alejarme cinco minutos', labelKey: 'care.unravel.action.distance' },
      { icon: 'shield', value: 'No hacer nada por ahora', labelKey: 'care.unravel.action.nothing' },
      { icon: 'calendar', value: 'Elegirlo más tarde', labelKey: 'care.unravel.action.later' },
    ],
  },
];

const SMALL_OPTIONS: { icon: IconName; value: string; labelKey: string }[] = [
  { icon: 'pulse', value: 'Beber un vaso de agua', labelKey: 'care.small.option.water' },
  { icon: 'globe', value: 'Abrir una ventana y respirar', labelKey: 'care.small.option.window' },
  { icon: 'trend', value: 'Caminar durante dos minutos', labelKey: 'care.small.option.walk' },
  { icon: 'heart', value: 'Estirar hombros y cuello', labelKey: 'care.small.option.stretch' },
  { icon: 'message', value: 'Escribir a alguien de confianza', labelKey: 'care.small.option.message' },
  { icon: 'pause', value: 'Descansar sin sentir culpa', labelKey: 'care.small.option.rest' },
];

const COMPANY_OPTIONS: {
  key: string;
  icon: IconName;
  titleKey: string;
  copyKey: string;
  actionKey: string;
}[] = [
  {
    key: 'read',
    icon: 'book',
    titleKey: 'care.company.option.read.title',
    copyKey: 'care.company.option.read.copy',
    actionKey: 'care.company.option.read.action',
  },
  {
    key: 'message',
    icon: 'message',
    titleKey: 'care.company.option.message.title',
    copyKey: 'care.company.option.message.copy',
    actionKey: 'care.company.option.message.action',
  },
  {
    key: 'resources',
    icon: 'shield',
    titleKey: 'care.company.option.resources.title',
    copyKey: 'care.company.option.resources.copy',
    actionKey: 'care.company.option.resources.action',
  },
];

const DISTRACT_OPTIONS: { key: string; icon: IconName; titleKey: string; copyKey: string }[] = [
  {
    key: 'walk',
    icon: 'trend',
    titleKey: 'care.distract.option.walk.title',
    copyKey: 'care.distract.option.walk.copy',
  },
  {
    key: 'music',
    icon: 'music',
    titleKey: 'care.distract.option.music.title',
    copyKey: 'care.distract.option.music.copy',
  },
  {
    key: 'tidy',
    icon: 'sparkle',
    titleKey: 'care.distract.option.tidy.title',
    copyKey: 'care.distract.option.tidy.copy',
  },
  {
    key: 'window',
    icon: 'globe',
    titleKey: 'care.distract.option.window.title',
    copyKey: 'care.distract.option.window.copy',
  },
];

const EFFECTS: { value: CareOutcome; labelKey: string }[] = [
  { value: 'better', labelKey: 'care.effect.better' },
  { value: 'same', labelKey: 'care.effect.same' },
  { value: 'worse', labelKey: 'care.effect.worse' },
  { value: 'unsure', labelKey: 'care.effect.unsure' },
];

const RECOGNITION: Record<CareActivityType, { titleKey: string; copyKey: string }> = {
  BREATHING: {
    titleKey: 'care.recognition.breathing.title',
    copyKey: 'care.recognition.breathing.copy',
  },
  UNRAVEL: {
    titleKey: 'care.recognition.unravel.title',
    copyKey: 'care.recognition.unravel.copy',
  },
  SMALL_STEP: {
    titleKey: 'care.recognition.small.title',
    copyKey: 'care.recognition.small.copy',
  },
  VENT: {
    titleKey: 'care.recognition.vent.title',
    copyKey: 'care.recognition.vent.copy',
  },
  COMPANY: {
    titleKey: 'care.recognition.company.title',
    copyKey: 'care.recognition.company.copy',
  },
  DISTRACT: {
    titleKey: 'care.recognition.distract.title',
    copyKey: 'care.recognition.distract.copy',
  },
};

const EMPTY_ANSWERS: UnravelAnswers = { origin: '', need: '', action: '' };

function initialsOf(name?: string | null) {
  if (!name) return '?';
  return name.trim().slice(0, 2).toUpperCase();
}

function moodEmoji(name: string | null | undefined) {
  return (name && MOOD_EMOJI[name]) || '·';
}

function formatClock(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

function unravelReflection(feeling: string, answers: UnravelAnswers, t: Translate) {
  return [
    t('care.summary.feeling', { value: feeling }),
    t('care.summary.origin', { value: choiceLabel(answers.origin, t) }),
    t('care.summary.need', { value: choiceLabel(answers.need, t) }),
    t('care.summary.action', { value: choiceLabel(answers.action, t) }),
  ].join('\n');
}

/** Traduce etiquetas guardadas como valor estable en español. */
function choiceLabel(value: string, t: Translate): string {
  for (const step of UNRAVEL_STEPS) {
    const choice = step.choices.find((item) => item.value === value);
    if (choice) return t(choice.labelKey);
  }
  const option = SMALL_OPTIONS.find((item) => item.value === value);
  return option ? t(option.labelKey) : value;
}

function pendingAction(activity: CareActivity, t: Translate): string {
  const value = activity.metadata?.action;
  return typeof value === 'string' && value.trim() ? value : t('care.pending.fallback');
}
function Recognition({ activity, completion }: { activity: CareActivityType; completion: Completion | null }) {
  const { t } = useI18n();
  if (!completion) return null;
  const copy = RECOGNITION[activity];

  return (
    <section className="care-recognition" aria-live="polite">
      <div className="care-recognition-mark">
        <Icon name="sparkle" />
      </div>
      <div>
        <span className="micro-label">{t('care.recognition.badge')}</span>
        <h3>{t(copy.titleKey)}</h3>
        <p>{t(copy.copyKey)}</p>
        <small>
          {completion.awarded
            ? t('care.recognition.awarded')
            : t('care.recognition.already')}
        </small>
      </div>
    </section>
  );
}

function ReflectionEditor({
  value,
  onChange,
  onSave,
  saving,
  saved,
  disabled,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  onSave: () => void;
  saving: boolean;
  saved: boolean;
  disabled: boolean;
  placeholder: string;
}) {
  const { t } = useI18n();
  return (
    <div className="care-reflection">
      <label className="field-label" htmlFor="careReflection">
        {t('care.reflection.label')}
      </label>
      <textarea
        id="careReflection"
        className="field"
        value={value}
        maxLength={5000}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
      />
      <div className="care-reflection-actions">
        <button
          className="secondary"
          type="button"
          onClick={onSave}
          disabled={disabled || saving || saved || !value.trim()}
        >
          {saving
            ? t('care.saving')
            : saved
              ? t('care.reflection.saved')
              : t('care.reflection.save')}
        </button>
        <small>{t('care.reflection.onlyYou')}</small>
      </div>
    </div>
  );
}

export default function CarePage() {
  const router = useRouter();
  const { t } = useI18n();

  const [character, setCharacter] = useState<CharacterSummary | null>(null);
  const [latestMood, setLatestMood] = useState<LatestMood | null>(null);
  const [pendingSteps, setPendingSteps] = useState<CareActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [guest, setGuest] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  const [view, setView] = useState<View>('library');
  const [completion, setCompletion] = useState<Completion | null>(null);
  const [reflection, setReflection] = useState('');
  const [savingActivity, setSavingActivity] = useState(false);
  const [savingReflection, setSavingReflection] = useState(false);
  const [activityError, setActivityError] = useState('');

  const [breath, setBreath] = useState<BreathState>({
    stage: 'intro',
    remaining: 60,
    phase: 0,
    phaseRemaining: BREATH_PHASES[0].seconds,
    paused: false,
    calmBefore: 5,
    effect: null,
  });
  const breathSavedRef = useRef(false);

  const [unravel, setUnravel] = useState<{ step: number; answers: UnravelAnswers }>({
    step: 0,
    answers: EMPTY_ANSWERS,
  });
  const [unravelDone, setUnravelDone] = useState(false);

  const [small, setSmall] = useState<SmallState | null>(null);
  const [ventText, setVentText] = useState('');
  const [ventSaved, setVentSaved] = useState(false);
  const [companyChoice, setCompanyChoice] = useState<string | null>(null);
  const [companyDone, setCompanyDone] = useState(false);
  const [distractChoice, setDistractChoice] = useState<string | null>(null);
  const [distractDone, setDistractDone] = useState(false);

  const [sheet, setSheet] = useState<{ title: string; rows: SheetRow[] } | null>(null);
  const [toast, setToast] = useState('');
  const [summaryHidden, setSummaryHidden] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2600);
  }, []);

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );

  useEffect(() => {
    const verify = async () => {
      if (!(await ensureAccessToken())) {
        setGuest(true);
        setLoading(false);
        return;
      }

      try {
        const [characterRes, latestRes] = await Promise.all([
          authFetch(`${API_URL}/characters/me`),
          listEmotionalLogs({ limit: 1 }),
        ]);

        if (characterRes.status === 401) {
          tokenStorage.clear();
          setGuest(true);
          return;
        }
        if (characterRes.status === 404) {
          router.replace('/onboarding');
          return;
        }
        if (characterRes.ok) setCharacter(await characterRes.json());

        if (latestRes.status === 'ok') {
          const latest = latestRes.data.items[0];
          if (latest) setLatestMood({ name: latest.emotion.name, intensity: latest.intensity });
        }
      } catch (err) {
        console.error('Error verificando sesión', err);
      } finally {
        setLoading(false);
      }
    };

    void verify();
  }, [router]);

  const resetToLibrary = useCallback(() => {
    setView('library');
    setCompletion(null);
    setReflection('');
    setActivityError('');
    setBreath({
      stage: 'intro',
      remaining: 60,
      phase: 0,
      phaseRemaining: BREATH_PHASES[0].seconds,
      paused: false,
      calmBefore: 5,
      effect: null,
    });
    breathSavedRef.current = false;
    setUnravel({ step: 0, answers: EMPTY_ANSWERS });
    setUnravelDone(false);
    setSmall(null);
    setVentText('');
    setVentSaved(false);
    setCompanyChoice(null);
    setCompanyDone(false);
    setDistractChoice(null);
    setDistractDone(false);
  }, []);

  const openActivity = useCallback(
    (next: View) => {
      resetToLibrary();
      setView(next);
    },
    [resetToLibrary],
  );

  const loadPendingSteps = useCallback(async () => {
    const result = await listCareActivities();
    if (result.status !== 'ok') return;
    setPendingSteps(
      result.data.items.filter((item) => item.activity === 'SMALL_STEP' && item.status === 'PLANNED'),
    );
  }, []);

  useEffect(() => {
    if (!loading && !guest) void loadPendingSteps();
  }, [loading, loadPendingSteps]);

  const recordActivity = useCallback(
    async (
      activity: CareActivityType,
      payload: {
        status?: CareActivityStatus;
        reflection?: string;
        outcome?: CareOutcome;
        metadata?: Record<string, unknown>;
      } = {},
    ): Promise<Completion | null> => {
      setSavingActivity(true);
      setActivityError('');

      const result = await createCareActivity({
        activity,
        status: payload.status ?? 'COMPLETED',
        ...(payload.reflection ? { reflection: payload.reflection } : {}),
        ...(payload.outcome ? { outcome: payload.outcome } : {}),
        ...(payload.metadata ? { metadata: payload.metadata } : {}),
      });

      setSavingActivity(false);

      if (result.status !== 'ok') {
        setActivityError(result.message);
        notify(result.message);
        return null;
      }

      if (result.data.status === 'COMPLETED') {
        const nextCompletion: Completion = {
          id: result.data.id,
          awarded: result.data.treeDropAwarded === true,
          reflectionSaved: Boolean(result.data.reflection),
        };
        setCompletion(nextCompletion);
        return nextCompletion;
      }

      return null;
    },
    [notify],
  );

  useEffect(() => {
    if (view !== 'calm' || breath.stage !== 'running' || breath.paused) return;

    const timer = setInterval(() => {
      setBreath((prev) => {
        if (prev.remaining <= 1) return { ...prev, remaining: 0 };

        const nextPhaseRemaining = prev.phaseRemaining - 1;
        if (nextPhaseRemaining <= 0) {
          const nextPhase = (prev.phase + 1) % BREATH_PHASES.length;
          return {
            ...prev,
            remaining: prev.remaining - 1,
            phase: nextPhase,
            phaseRemaining: BREATH_PHASES[nextPhase].seconds,
          };
        }

        return { ...prev, remaining: prev.remaining - 1, phaseRemaining: nextPhaseRemaining };
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [view, breath.stage, breath.paused]);

  useEffect(() => {
    if (view !== 'calm' || breath.stage !== 'running' || breath.remaining > 0) return;
    setBreath((prev) => ({ ...prev, stage: 'done' }));
  }, [view, breath.stage, breath.remaining]);

  useEffect(() => {
    if (view !== 'calm' || breath.stage !== 'done' || breathSavedRef.current) return;
    breathSavedRef.current = true;
    void recordActivity('BREATHING', {
      metadata: {
        calmBefore: breath.calmBefore,
        seconds: Math.max(0, 60 - breath.remaining),
      },
    }).then((saved) => {
      if (!saved) breathSavedRef.current = false;
    });
  }, [view, breath.stage, breath.calmBefore, breath.remaining, recordActivity]);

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

  const startBreathing = () => {
    breathSavedRef.current = false;
    setCompletion(null);
    setReflection('');
    setActivityError('');
    setBreath((prev) => ({
      ...prev,
      stage: 'running',
      remaining: 60,
      phase: 0,
      phaseRemaining: BREATH_PHASES[0].seconds,
      paused: false,
      effect: null,
    }));
  };

  const finishBreathing = () => {
    setBreath((prev) => ({ ...prev, stage: 'done' }));
  };

  const chooseBreathEffect = async (outcome: CareOutcome) => {
    setBreath((prev) => ({ ...prev, effect: outcome }));
    if (!completion) return;

    setSavingActivity(true);
    const result = await updateCareActivity(completion.id, { outcome });
    setSavingActivity(false);

    if (result.status !== 'ok') {
      setActivityError(result.message);
      return;
    }

    setCompletion({
      ...completion,
      awarded: completion.awarded || result.data.treeDropAwarded === true,
    });
    notify(t('care.toast.effectSaved'));
  };

  const saveReflection = async () => {
    if (!completion) return;
    const text = reflection.trim();
    if (!text) {
      setActivityError(t('care.reflection.empty'));
      return;
    }

    setSavingReflection(true);
    setActivityError('');
    const result = await updateCareActivity(completion.id, { reflection: text });
    setSavingReflection(false);

    if (result.status !== 'ok') {
      setActivityError(result.message);
      return;
    }

    setCompletion({
      ...completion,
      awarded: completion.awarded || result.data.treeDropAwarded === true,
      reflectionSaved: true,
    });
    notify(t('care.toast.reflectionSaved'));
  };

  const chooseUnravel = (key: keyof UnravelAnswers, value: string) => {
    const answers = { ...unravel.answers, [key]: value };

    if (unravel.step < UNRAVEL_STEPS.length - 1) {
      setUnravel({ step: unravel.step + 1, answers });
      return;
    }

    setUnravel({ step: unravel.step, answers });
    setUnravelDone(true);
    void recordActivity('UNRAVEL', {
      metadata: {
        feeling: latestMood?.name ?? 'Neutral',
        ...answers,
      },
    });
  };

  const chooseSmall = (action: string) => {
    setSmall({ action, plannedId: null, completed: false, awarded: false });
    setCompletion(null);
    setReflection('');
    setActivityError('');
  };

  const planSmall = async () => {
    if (!small) return;
    setSavingActivity(true);
    setActivityError('');
    const result = await createCareActivity({
      activity: 'SMALL_STEP',
      status: 'PLANNED',
      metadata: { action: small.action },
    });
    setSavingActivity(false);

    if (result.status !== 'ok') {
      setActivityError(result.message);
      return;
    }

    setSmall({ ...small, plannedId: result.data.id });
    void loadPendingSteps();
    notify(t('care.toast.stepPlanned'));
  };

  const completePlannedSmall = async () => {
    if (!small?.plannedId) return;
    setSavingActivity(true);
    setActivityError('');
    const result = await updateCareActivity(small.plannedId, { status: 'COMPLETED' });
    setSavingActivity(false);

    if (result.status !== 'ok') {
      setActivityError(result.message);
      return;
    }

    const nextCompletion: Completion = {
      id: result.data.id,
      awarded: result.data.treeDropAwarded === true,
      reflectionSaved: Boolean(result.data.reflection),
    };
    setCompletion(nextCompletion);
    setSmall({ ...small, completed: true, awarded: nextCompletion.awarded });
    void loadPendingSteps();
    notify(t('care.toast.stepCompleted'));
  };

  const completePendingStep = async (activity: CareActivity) => {
    setSavingActivity(true);
    setActivityError('');
    const result = await updateCareActivity(activity.id, { status: 'COMPLETED' });
    setSavingActivity(false);

    if (result.status !== 'ok') {
      setActivityError(result.message);
      notify(result.message);
      return;
    }

    const nextCompletion: Completion = {
      id: result.data.id,
      awarded: result.data.treeDropAwarded === true,
      reflectionSaved: Boolean(result.data.reflection),
    };
    setCompletion(nextCompletion);
    setReflection('');
    setSmall({
      action: pendingAction(activity, t),
      plannedId: activity.id,
      completed: true,
      awarded: nextCompletion.awarded,
    });
    setView('small');
    void loadPendingSteps();
    notify(t('care.toast.stepCompleted'));
  };

  const completeSmallNow = async () => {
    if (!small) return;
    const nextCompletion = await recordActivity('SMALL_STEP', {
      metadata: { action: small.action },
    });
    if (nextCompletion) setSmall({ ...small, completed: true, awarded: nextCompletion.awarded });
  };

  const saveVent = async () => {
    const text = ventText.trim();
    if (!text) {
      setActivityError(t('care.vent.empty'));
      return;
    }

    setSavingActivity(true);
    setActivityError('');
    const result = await createCareActivity({
      activity: 'VENT',
      reflection: text,
      metadata: { private: true },
    });
    setSavingActivity(false);

    if (result.status !== 'ok') {
      setActivityError(result.message);
      return;
    }

    const nextCompletion: Completion = {
      id: result.data.id,
      awarded: result.data.treeDropAwarded === true,
      reflectionSaved: true,
    };
    setCompletion(nextCompletion);
    setVentSaved(true);
    setVentText('');
    notify(t('care.toast.ventSaved'));
  };

  const completeCompany = async () => {
    const nextCompletion = await recordActivity('COMPANY', {
      metadata: { choice: companyChoice },
    });
    if (nextCompletion) setCompanyDone(true);
  };

  const completeDistract = async () => {
    const nextCompletion = await recordActivity('DISTRACT', {
      metadata: { choice: distractChoice },
    });
    if (nextCompletion) setDistractDone(true);
  };

  const copyCompanionMessage = async () => {
    const message = t('care.companion.message');
    try {
      await navigator.clipboard.writeText(message);
      notify(t('care.toast.messageCopied'));
    } catch {
      notify(t('care.toast.copyFailed'));
    }
  };

  const phase = BREATH_PHASES[breath.phase] ?? BREATH_PHASES[0];
  const elapsed = 60 - breath.remaining;
  const unravelFeeling = latestMood?.name ?? 'Neutral';

  if (loading) {
    return (
      <PageSkeleton variant="grid" />
    );
  }

  if (guest) {
    return (
      <GuestPreview
        activeRoute="mood"
        title={t('guestPreview.care.title')}
        copy={t('guestPreview.care.copy')}
        muted={t('guestPreview.care.muted')}
        top={<MiEspacioNav active="care" />}
        returnTo="/cuidarme"
      />
    );
  }

  const renderLibrary = () => (
    <>
      <section className="support-hero card space-description">
        <div>
          <span className="micro-label">{t('care.badge')}</span>
          <h1>{t('spaceNav.care')}</h1>
          <p>{t('care.subtitle')}</p>
        </div>
        <button className="guide-btn" type="button" onClick={() => setGuideOpen(true)} aria-label={t('care.guideAria')}>
          <Icon name="help" />
          <span>{t('diary.guide')}</span>
        </button>
      </section>

      {pendingSteps.length ? (
        <section className="care-pending card">
          <div className="care-section-heading">
            <div>
              <span className="micro-label">{t('care.pending.badge')}</span>
              <h2>{t('care.pending.title')}</h2>
              <p>{t('care.pending.copy')}</p>
            </div>
          </div>
          <div className="care-pending-list">
            {pendingSteps.map((step) => (
              <div className="care-pending-row" key={step.id}>
                <div>
                  <b>{pendingAction(step, t)}</b>
                  <small>{t('care.pending.saved')}</small>
                </div>
                <button
                  className="secondary"
                  type="button"
                  onClick={() => void completePendingStep(step)}
                  disabled={savingActivity}
                >
                  {t('care.done')}
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <div className="section-heading">
        <div>
          <span className="micro-label">{t('care.experiences.badge')}</span>
          <h2>{t('care.experiences.title')}</h2>
          <p>{t('care.experiences.copy')}</p>
        </div>
      </div>

      <div className="experience-grid">
        <button type="button" onClick={() => openActivity('calm')}>
          <span>🌬️</span>
          <div>
            <small>{t('care.duration.oneMinute')}</small>
            <b>{t('care.activity.calm.title')}</b>
            <p>{t('care.activity.calm.copy')}</p>
          </div>
          <em>{t('care.start')}</em>
        </button>
        <button type="button" onClick={() => openActivity('thoughts')}>
          <span>🧩</span>
          <div>
            <small>{t('care.duration.twoMinutes')}</small>
            <b>{t('care.activity.thoughts.title')}</b>
            <p>{t('care.activity.thoughts.copy')}</p>
          </div>
          <em>{t('care.start')}</em>
        </button>
        <button type="button" onClick={() => openActivity('small')}>
          <span>👣</span>
          <div>
            <small>{t('care.duration.oneMinute')}</small>
            <b>{t('care.activity.small.title')}</b>
            <p>{t('care.activity.small.copy')}</p>
          </div>
          <em>{t('care.start')}</em>
        </button>
      </div>

      <section className="other-support card">
        <div className="section-heading">
          <div>
            <h2>{t('care.other.title')}</h2>
          </div>
        </div>
        <div className="support-rows">
          <button type="button" onClick={() => openActivity('vent')}>
            <span>✍️</span>
            <div>
              <b>{t('care.activity.vent.title')}</b>
              <small>{t('care.activity.vent.copy')}</small>
            </div>
            <Icon name="chevron" />
          </button>
          <button type="button" onClick={() => openActivity('company')}>
            <span>🫶</span>
            <div>
              <b>{t('care.activity.company.title')}</b>
              <small>{t('care.activity.company.copy')}</small>
            </div>
            <Icon name="chevron" />
          </button>
          <button type="button" onClick={() => openActivity('distract')}>
            <span>🎧</span>
            <div>
              <b>{t('care.activity.distract.title')}</b>
              <small>{t('care.activity.distract.copy')}</small>
            </div>
            <Icon name="chevron" />
          </button>
        </div>
      </section>

      <section className="safety-inline card">
        <div>
          <Icon name="shield" />
        </div>
        <div>
          <b>{t('care.safety.title')}</b>
          <p>{t('care.safety.copy')}</p>
        </div>
        <button className="secondary" type="button" onClick={() => router.push('/ayuda')}>
          {t('care.safety.cta')}
        </button>
      </section>
    </>
  );

  const renderBreathCompletion = () => (
    <section className="care-panel card care-completion">
      <button className="ghost care-back" type="button" onClick={resetToLibrary}>
        <Icon name="chevron" /> {t('care.back')}
      </button>
      <div className="care-check">
        <Icon name="check" />
      </div>
      <span className="micro-label">{t('care.breath.doneBadge')}</span>
      <h2>{t('care.breath.doneTitle')}</h2>
      <p>{t('care.breath.doneCopy')}</p>

      <div className="care-before-after">
        <span>
          {t('care.beforeWord')} <b>{breath.calmBefore}/10</b>
        </span>
        <i />
        <span>
          {t('care.nowWord')} <b>{t('care.nowQuestion')}</b>
        </span>
      </div>

      <div className="care-effect-buttons">
        {EFFECTS.map((effect) => (
          <button
            key={effect.value}
            className={breath.effect === effect.value ? 'selected' : undefined}
            type="button"
            onClick={() => void chooseBreathEffect(effect.value)}
            disabled={savingActivity || !completion}
          >
            {t(effect.labelKey)}
          </button>
        ))}
      </div>

      {!completion && savingActivity ? <p className="care-note">{t('care.breath.saving')}</p> : null}

      <Recognition activity="BREATHING" completion={completion} />

      <ReflectionEditor
        value={reflection}
        onChange={setReflection}
        onSave={() => void saveReflection()}
        saving={savingReflection}
        saved={completion?.reflectionSaved === true}
        disabled={!completion}
        placeholder={t('care.reflection.breath')}
      />

      {activityError ? (
        <div className="auth-error" role="alert">
          {activityError}
        </div>
      ) : null}

      <div className="care-actions">
        <button className="secondary" type="button" onClick={() => openActivity('calm')}>
          {t('care.repeat')}
        </button>
        <button className="ghost" type="button" onClick={resetToLibrary}>
          {t('care.back')}
        </button>
      </div>
    </section>
  );

  const renderCalm = () => {
    if (breath.stage === 'done') return renderBreathCompletion();

    if (breath.stage === 'running') {
      return (
        <section className="care-panel card">
          <div className="breath-top">
            <button className="ghost" type="button" onClick={resetToLibrary}>
              {t('care.exit')}
            </button>
            <div>
              <span className="micro-label">{t('care.breath.runningBadge')}</span>
              <b>{formatClock(breath.remaining)}</b>
            </div>
          </div>

          <div className={`breath-orb ${phase.key}`}>
            <div className="breath-rings">
              <i />
              <i />
              <i />
              <div className="breath-core">
                <strong>{t(phase.labelKey)}</strong>
                <span>{breath.phaseRemaining}</span>
              </div>
            </div>
          </div>

          <p className="breath-cue">{t(phase.cueKey)}</p>
          <div className="breath-progress">
            <i style={{ width: `${Math.min(100, (elapsed / 60) * 100)}%` }} />
          </div>

          <div className="breath-controls">
            <button className="secondary" type="button" onClick={() => setBreath((prev) => ({ ...prev, paused: !prev.paused }))}>
              {breath.paused ? t('care.resume') : t('care.pause')}
            </button>
            <button className="ghost" type="button" onClick={finishBreathing}>
              {t('care.finish')}
            </button>
          </div>

          <div className="body-reminders">
            <span>{t('care.breath.reminder1')}</span>
            <span>{t('care.breath.reminder2')}</span>
            <span>{t('care.breath.reminder3')}</span>
          </div>
          <div className="comfort-note">
            <Icon name="heart" /> {t('care.breath.comfort')}
          </div>
        </section>
      );
    }

    return (
      <section className="care-panel card">
        <button className="ghost care-back" type="button" onClick={resetToLibrary}>
          <Icon name="chevron" /> {t('care.back')}
        </button>
        <div className="care-context-line">
          {latestMood ? (
            <>
              {moodEmoji(latestMood.name)} {t('care.context.mood')} <b>{latestMood.name}</b>
            </>
          ) : (
            t('care.context.generic')
          )}
        </div>
        <div className="breath-title">
          <div className="care-symbol">
            <Icon name="pulse" />
          </div>
          <div>
            <span className="micro-label">{t('care.breath.introBadge')}</span>
            <h2>{t('care.activity.calm.title')}</h2>
            <p>{t('care.breath.introCopy')}</p>
          </div>
        </div>

        <div className="calm-check">
          <label htmlFor="calmBefore">
            <span>{t('care.breath.beforeLabel')}</span>
            <b>
              {t('care.breath.intensity')} <em>{breath.calmBefore}/10</em>
            </b>
          </label>
          <input
            id="calmBefore"
            type="range"
            min={1}
            max={10}
            value={breath.calmBefore}
            onChange={(event) => setBreath((prev) => ({ ...prev, calmBefore: Number(event.target.value) }))}
          />
        </div>

        <div className="breath-sequence">
          <div>
            <span>1</span>
            <b>{t('care.breath.inhale')}</b>
            <small>{t('care.seconds', { count: 4 })}</small>
          </div>
          <div>
            <span>2</span>
            <b>{t('care.breath.hold')}</b>
            <small>{t('care.seconds', { count: 2 })}</small>
          </div>
          <div>
            <span>3</span>
            <b>{t('care.breath.exhale')}</b>
            <small>{t('care.seconds', { count: 6 })}</small>
          </div>
        </div>

        <button className="primary breath-start" type="button" onClick={startBreathing}>
          {t('care.breath.start')}
        </button>
        <button className="text-link alternative-calm" type="button" onClick={() => openActivity('thoughts')}>
          {t('care.breath.alternative')}
        </button>
      </section>
    );
  };

  const renderThoughts = () => {
    if (unravelDone) {
      return (
        <section className="care-panel card care-completion">
          <button className="ghost care-back" type="button" onClick={resetToLibrary}>
            <Icon name="chevron" /> {t('care.backToHelp')}
          </button>
          <div className="care-check">
            <Icon name="sparkle" />
          </div>
          <span className="micro-label">{t('care.thoughts.doneBadge')}</span>
          <h2>{t('care.thoughts.doneTitle')}</h2>
          <p>{t('care.thoughts.doneCopy')}</p>

          <div className="care-summary">
            <div>
              <small>{t('care.thoughts.feeling')}</small>
              <b>{unravelFeeling}</b>
            </div>
            <div>
              <small>{t('care.thoughts.origin')}</small>
              <b>{choiceLabel(unravel.answers.origin, t)}</b>
            </div>
            <div>
              <small>{t('care.thoughts.need')}</small>
              <b>{choiceLabel(unravel.answers.need, t)}</b>
            </div>
            <div>
              <small>{t('care.thoughts.action')}</small>
              <b>{choiceLabel(unravel.answers.action, t)}</b>
            </div>
          </div>

          <Recognition activity="UNRAVEL" completion={completion} />

          <button
            className="text-link care-use-summary"
            type="button"
            onClick={() => setReflection(unravelReflection(unravelFeeling, unravel.answers, t))}
          >
            {t('care.thoughts.useSummary')}
          </button>

          <ReflectionEditor
            value={reflection}
            onChange={setReflection}
            onSave={() => void saveReflection()}
            saving={savingReflection}
            saved={completion?.reflectionSaved === true}
            disabled={!completion}
            placeholder={t('care.reflection.thoughts')}
          />

          {activityError ? (
            <div className="auth-error" role="alert">
              {activityError}
            </div>
          ) : null}

          <div className="care-actions">
            <button className="secondary" type="button" onClick={() => openActivity('thoughts')}>
              {t('care.restart')}
            </button>
            <button className="ghost" type="button" onClick={resetToLibrary}>
              {t('care.back')}
            </button>
          </div>
          <div className="care-note">
            <Icon name="lock" /> {t('care.thoughts.note')}
          </div>
        </section>
      );
    }

    const step = UNRAVEL_STEPS[unravel.step] ?? UNRAVEL_STEPS[0];
    const selected = unravel.answers[step.key];

    return (
      <section className="care-panel card">
        <div className="care-panel-head">
          <button
            className="ghost care-back"
            type="button"
            onClick={() => {
              if (unravel.step === 0) resetToLibrary();
              else setUnravel((prev) => ({ ...prev, step: prev.step - 1 }));
            }}
          >
            <Icon name="chevron" /> {unravel.step === 0 ? t('care.back') : t('common.previous')}
          </button>
          <span className="privacy-badge">
            <Icon name="lock" /> {t('common.private')}
          </span>
        </div>

        <div className="care-context-line">
          {latestMood ? (
            <>
              {moodEmoji(latestMood.name)} {t('care.context.moodRecord')}{' '}
              <b>{latestMood.name} · {latestMood.intensity}/10</b>
            </>
          ) : (
            t('care.context.noRecord')
          )}
        </div>

        <div className="care-panel-title">
          <div className="care-symbol">
            <Icon name="book" />
          </div>
          <div>
            <span className="micro-label">{t('care.thoughts.badge')}</span>
            <h2>{t('care.activity.thoughts.title')}</h2>
            <p>{t('care.thoughts.intro')}</p>
          </div>
        </div>

        <div
          className="unravel-progress"
          aria-label={t('care.step.aria', { current: unravel.step + 1, total: UNRAVEL_STEPS.length })}
        >
          {UNRAVEL_STEPS.map((item, index) => (
            <i key={item.key} className={index <= unravel.step ? 'active' : undefined} />
          ))}
        </div>

        <div className="unravel-question">
          <span className="micro-label">
            {t('care.step.kicker', { current: unravel.step + 1, total: UNRAVEL_STEPS.length })}
          </span>
          <h3>{t(step.titleKey)}</h3>
          <p>{t(step.copyKey)}</p>
        </div>

        <div className="care-choice-grid">
          {step.choices.map((choice) => (
            <button
              key={choice.value}
              className={selected === choice.value ? 'selected' : undefined}
              type="button"
              onClick={() => chooseUnravel(step.key, choice.value)}
            >
              <span>
                <Icon name={choice.icon} />
              </span>
              <b>{t(choice.labelKey)}</b>
            </button>
          ))}
        </div>

        <div className="care-note">{t('care.thoughts.exitNote')}</div>
      </section>
    );
  };

  const renderSmall = () => {
    if (small?.completed) {
      return (
        <section className="care-panel card care-completion">
          <button className="ghost care-back" type="button" onClick={resetToLibrary}>
            <Icon name="chevron" /> {t('care.back')}
          </button>
          <div className="care-check">
            <Icon name="check" />
          </div>
          <span className="micro-label">{t('care.small.badge')}</span>
          <h2>{choiceLabel(small.action, t)}</h2>
          <p>{t('care.small.copy')}</p>

          <Recognition activity="SMALL_STEP" completion={completion} />

          <ReflectionEditor
            value={reflection}
            onChange={setReflection}
            onSave={() => void saveReflection()}
            saving={savingReflection}
            saved={completion?.reflectionSaved === true}
            disabled={!completion}
            placeholder={t('care.reflection.small')}
          />

          {activityError ? (
            <div className="auth-error" role="alert">
              {activityError}
            </div>
          ) : null}

          <div className="care-actions">
            <button className="secondary" type="button" onClick={() => setSmall(null)}>
              {t('care.small.chooseOther')}
            </button>
            <button className="ghost" type="button" onClick={resetToLibrary}>
              {t('care.back')}
            </button>
          </div>
        </section>
      );
    }

    if (small?.plannedId) {
      return (
        <section className="care-panel card care-completion">
          <button className="ghost care-back" type="button" onClick={resetToLibrary}>
            <Icon name="chevron" /> {t('care.back')}
          </button>
          <div className="care-check care-check-planned">
            <Icon name="calendar" />
          </div>
          <span className="micro-label">{t('care.small.plannedBadge')}</span>
          <h2>{choiceLabel(small.action, t)}</h2>
          <p>{t('care.small.plannedCopy')}</p>

          {activityError ? (
            <div className="auth-error" role="alert">
              {activityError}
            </div>
          ) : null}

          <div className="care-actions">
            <button className="primary" type="button" onClick={() => void completePlannedSmall()} disabled={savingActivity}>
              {savingActivity ? t('care.saving') : t('care.done')}
            </button>
            <button className="secondary" type="button" onClick={() => setSmall(null)}>
              {t('care.small.chooseOther')}
            </button>
            <button className="ghost" type="button" onClick={resetToLibrary}>
              {t('care.back')}
            </button>
          </div>
        </section>
      );
    }

    if (small) {
      return (
        <section className="care-panel card care-completion">
          <button className="ghost care-back" type="button" onClick={resetToLibrary}>
            <Icon name="chevron" /> {t('care.back')}
          </button>
          <div className="care-check">
            <Icon name="check" />
          </div>
          <span className="micro-label">{t('care.small.badge')}</span>
          <h2>{choiceLabel(small.action, t)}</h2>
          <p>{t('care.small.copy')}</p>

          {activityError ? (
            <div className="auth-error" role="alert">
              {activityError}
            </div>
          ) : null}

          <div className="care-actions">
            <button className="primary" type="button" onClick={() => void planSmall()} disabled={savingActivity}>
              {savingActivity ? t('care.saving') : t('care.small.planNow')}
            </button>
            <button className="secondary" type="button" onClick={() => void completeSmallNow()} disabled={savingActivity}>
              {t('care.done')}
            </button>
            <button className="ghost" type="button" onClick={() => setSmall(null)}>
              {t('care.small.chooseOther')}
            </button>
          </div>
        </section>
      );
    }

    return (
      <section className="care-panel card">
        <div className="care-panel-head">
          <button className="ghost care-back" type="button" onClick={resetToLibrary}>
            <Icon name="chevron" /> {t('care.back')}
          </button>
          <span className="privacy-badge">
            <Icon name="lock" /> {t('common.private')}
          </span>
        </div>

        <div className="care-context-line">
          {latestMood ? (
            <>
              {moodEmoji(latestMood.name)} {t('care.context.suggested')}{' '}
              <b>{latestMood.name} · {latestMood.intensity}/10</b>
            </>
          ) : (
            t('care.context.suggestion')
          )}
        </div>

        <div className="care-panel-title">
          <div className="care-symbol">
            <Icon name="check" />
          </div>
          <div>
            <span className="micro-label">{t('care.small.badgeLong')}</span>
            <h2>{t('care.activity.small.title')}</h2>
            <p>{t('care.small.intro')}</p>
          </div>
        </div>

        <div className="care-choice-grid care-choice-grid-small">
          {SMALL_OPTIONS.map((option) => (
            <button key={option.value} type="button" onClick={() => chooseSmall(option.value)}>
              <span>
                <Icon name={option.icon} />
              </span>
              <b>{t(option.labelKey)}</b>
            </button>
          ))}
        </div>

        <div className="care-note">{t('care.small.note')}</div>
      </section>
    );
  };

  const renderVent = () => {
    if (ventSaved) {
      return (
        <section className="care-panel card care-completion">
          <button className="ghost care-back" type="button" onClick={resetToLibrary}>
            <Icon name="chevron" /> {t('care.back')}
          </button>
          <div className="care-check">
            <Icon name="check" />
          </div>
          <span className="micro-label">{t('care.vent.doneBadge')}</span>
          <h2>{t('care.vent.doneTitle')}</h2>
          <p>{t('care.vent.doneCopy')}</p>

          <Recognition activity="VENT" completion={completion} />

          <div className="care-actions">
            <button
              className="secondary"
              type="button"
              onClick={() => {
                setVentSaved(false);
                setCompletion(null);
                setVentText('');
                setActivityError('');
              }}
            >
              {t('care.vent.again')}
            </button>
            <button className="ghost" type="button" onClick={resetToLibrary}>
              {t('care.back')}
            </button>
          </div>
        </section>
      );
    }

    return (
      <section className="care-panel card">
        <div className="care-panel-head">
          <button className="ghost care-back" type="button" onClick={resetToLibrary}>
            <Icon name="chevron" /> {t('care.back')}
          </button>
          <span className="privacy-badge">
            <Icon name="lock" /> {t('common.private')}
          </span>
        </div>

        <div className="care-panel-title">
          <div className="care-symbol">
            <Icon name="message" />
          </div>
          <div>
            <span className="micro-label">{t('care.vent.badge')}</span>
            <h2>{t('care.activity.vent.title')}</h2>
            <p>{t('care.vent.intro')}</p>
          </div>
        </div>

        <label className="field-label" htmlFor="ventText">
          {t('care.vent.label')}
        </label>
        <textarea
          id="ventText"
          className="field care-vent-text"
          value={ventText}
          maxLength={5000}
          onChange={(event) => setVentText(event.target.value)}
          placeholder={t('care.vent.placeholder')}
        />

        {activityError ? (
          <div className="auth-error" role="alert">
            {activityError}
          </div>
        ) : null}

        <div className="care-actions">
          <button className="primary" type="button" onClick={() => void saveVent()} disabled={savingActivity}>
            {savingActivity ? t('care.saving') : t('care.vent.save')}
          </button>
          <button className="ghost" type="button" onClick={resetToLibrary}>
            {t('care.discard')}
          </button>
        </div>

        <div className="care-note">
          <Icon name="lock" /> {t('care.vent.note')}
        </div>
      </section>
    );
  };

  const renderCompany = () => {
    if (companyDone) {
      return (
        <section className="care-panel card care-completion">
          <button className="ghost care-back" type="button" onClick={resetToLibrary}>
            <Icon name="chevron" /> {t('care.back')}
          </button>
          <div className="care-check">
            <Icon name="heart" />
          </div>
          <span className="micro-label">{t('care.company.doneBadge')}</span>
          <h2>{t('care.company.doneTitle')}</h2>
          <p>{t('care.company.doneCopy')}</p>

          <Recognition activity="COMPANY" completion={completion} />

          <ReflectionEditor
            value={reflection}
            onChange={setReflection}
            onSave={() => void saveReflection()}
            saving={savingReflection}
            saved={completion?.reflectionSaved === true}
            disabled={!completion}
            placeholder={t('care.reflection.moment')}
          />

          {activityError ? (
            <div className="auth-error" role="alert">
              {activityError}
            </div>
          ) : null}

          <div className="care-actions">
            <button className="secondary" type="button" onClick={() => openActivity('company')}>
              {t('care.seeOptionsAgain')}
            </button>
            <button className="ghost" type="button" onClick={resetToLibrary}>
              {t('care.back')}
            </button>
          </div>
        </section>
      );
    }

    const selected = COMPANY_OPTIONS.find((option) => option.key === companyChoice);

    return (
      <section className="care-panel card">
        <div className="care-panel-head">
          <button className="ghost care-back" type="button" onClick={resetToLibrary}>
            <Icon name="chevron" /> {t('care.back')}
          </button>
          <span className="privacy-badge">
            <Icon name="lock" /> {t('common.private')}
          </span>
        </div>

        <div className="care-panel-title">
          <div className="care-symbol">
            <Icon name="heart" />
          </div>
          <div>
            <span className="micro-label">{t('care.company.badge')}</span>
            <h2>{t('care.activity.company.title')}</h2>
            <p>{t('care.company.intro')}</p>
          </div>
        </div>

        <div className="care-option-grid">
          {COMPANY_OPTIONS.map((option) => (
            <button
              key={option.key}
              className={companyChoice === option.key ? 'selected' : undefined}
              type="button"
              onClick={() => setCompanyChoice(option.key)}
            >
              <span>
                <Icon name={option.icon} />
              </span>
              <div>
                <b>{t(option.titleKey)}</b>
                <small>{t(option.copyKey)}</small>
              </div>
            </button>
          ))}
        </div>

        {selected ? (
          <div className="care-option-action">
            <button
              className="secondary"
              type="button"
              onClick={() => {
                if (selected.key === 'read') router.push('/explorar');
                else if (selected.key === 'resources') router.push('/soporte');
                else void copyCompanionMessage();
              }}
            >
              {t(selected.actionKey)}
            </button>
            {selected.key === 'message' ? (
              <small>“{t('care.companion.message')}”</small>
            ) : null}
          </div>
        ) : null}

        {activityError ? (
          <div className="auth-error" role="alert">
            {activityError}
          </div>
        ) : null}

        <div className="care-actions">
          <button className="primary" type="button" onClick={() => void completeCompany()} disabled={savingActivity}>
            {savingActivity ? t('care.saving') : t('care.done')}
          </button>
          <button className="ghost" type="button" onClick={resetToLibrary}>
            {t('care.back')}
          </button>
        </div>

        <div className="care-note">
          <Icon name="shield" /> {t('care.company.note')}
        </div>
      </section>
    );
  };

  const renderDistract = () => {
    if (distractDone) {
      return (
        <section className="care-panel card care-completion">
          <button className="ghost care-back" type="button" onClick={resetToLibrary}>
            <Icon name="chevron" /> {t('care.back')}
          </button>
          <div className="care-check">
            <Icon name="music" />
          </div>
          <span className="micro-label">{t('care.distract.doneBadge')}</span>
          <h2>{t('care.distract.doneTitle')}</h2>
          <p>{t('care.distract.doneCopy')}</p>

          <Recognition activity="DISTRACT" completion={completion} />

          <ReflectionEditor
            value={reflection}
            onChange={setReflection}
            onSave={() => void saveReflection()}
            saving={savingReflection}
            saved={completion?.reflectionSaved === true}
            disabled={!completion}
            placeholder={t('care.reflection.moment')}
          />

          {activityError ? (
            <div className="auth-error" role="alert">
              {activityError}
            </div>
          ) : null}

          <div className="care-actions">
            <button className="secondary" type="button" onClick={() => openActivity('distract')}>
              {t('care.seeOptionsAgain')}
            </button>
            <button className="ghost" type="button" onClick={resetToLibrary}>
              {t('care.back')}
            </button>
          </div>
        </section>
      );
    }

    return (
      <section className="care-panel card">
        <div className="care-panel-head">
          <button className="ghost care-back" type="button" onClick={resetToLibrary}>
            <Icon name="chevron" /> {t('care.back')}
          </button>
          <span className="privacy-badge">
            <Icon name="lock" /> {t('common.private')}
          </span>
        </div>

        <div className="care-panel-title">
          <div className="care-symbol">
            <Icon name="music" />
          </div>
          <div>
            <span className="micro-label">{t('care.duration.fiveMinutes')}</span>
            <h2>{t('care.activity.distract.title')}</h2>
            <p>{t('care.distract.intro')}</p>
          </div>
        </div>

        <div className="care-option-grid">
          {DISTRACT_OPTIONS.map((option) => (
            <button
              key={option.key}
              className={distractChoice === option.key ? 'selected' : undefined}
              type="button"
              onClick={() => setDistractChoice(option.key)}
            >
              <span>
                <Icon name={option.icon} />
              </span>
              <div>
                <b>{t(option.titleKey)}</b>
                <small>{t(option.copyKey)}</small>
              </div>
            </button>
          ))}
        </div>

        {activityError ? (
          <div className="auth-error" role="alert">
            {activityError}
          </div>
        ) : null}

        <div className="care-actions">
          <button className="primary" type="button" onClick={() => void completeDistract()} disabled={savingActivity}>
            {savingActivity ? t('care.saving') : t('care.done')}
          </button>
          <button className="ghost" type="button" onClick={resetToLibrary}>
            {t('care.back')}
          </button>
        </div>

        <div className="care-note">{t('care.distract.note')}</div>
      </section>
    );
  };

  return (
    <WyFrame
      characterInitials={initialsOf(character?.name)}
      avatarUrl={character?.avatarUrl}
      activeRoute="tree"
      className="feed-home"
      onNavigate={navigate}
      onOpenAccount={openAccount}
      toast={toast}
      sheet={sheet ? <Sheet title={sheet.title} rows={sheet.rows} onClose={() => setSheet(null)} /> : null}
      rightRail={
        <RightRail
          summaryHidden={summaryHidden}
          onToggleSummary={() => setSummaryHidden((value) => !value)}
          onMood={() => router.push('/mi-estado')}
        />
      }
    >
      <section className="screen care-page">
        <MiEspacioNav active="care" />

        {view === 'library' ? renderLibrary() : null}
        {view === 'calm' ? renderCalm() : null}
        {view === 'thoughts' ? renderThoughts() : null}
        {view === 'small' ? renderSmall() : null}
        {view === 'vent' ? renderVent() : null}
        {view === 'company' ? renderCompany() : null}
        {view === 'distract' ? renderDistract() : null}


        {guideOpen ? (
          <div className="modal-layer">
            <Guide58Modal type="support" onClose={() => setGuideOpen(false)} />
          </div>
        ) : null}
      </section>
    </WyFrame>
  );
}
