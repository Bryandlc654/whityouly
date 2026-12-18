'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { API_URL } from '@/lib/api';
import { ensureAccessToken, authFetch, logout as endSession, tokenStorage } from '@/lib/auth';
import type { CharacterSummary } from '@/components/feed/types';
import WyFrame, { type WyRoute } from '@/components/wy/Shell';
import RightRail from '@/components/wy/RightRail';
import GuestPreview from '@/components/wy/GuestPreview';
import Icon from '@/components/wy/Icon';
import MiEspacioNav from '@/components/wy/MiEspacioNav';
import Guide58Modal from '@/components/wy/Guide58Modal';
import type { IconName } from '@/components/wy/icons';
import { Sheet, type SheetRow } from '@/components/wy/Overlays';
import { useI18n } from '@/components/providers/I18nProvider';
import { type TreePot, type TreeSpecies } from '@/components/wy/TreeArt';
import StageGlyph from '@/components/wy/StageGlyph';
import BonsaiArt from '@/components/wy/BonsaiArt';
import {
  getTree,
  updateTreeCustomization,
  type TreeDecoration,
  type TreePathKey,
  type TreeView,
} from '@/lib/tree';

type TreeTab = 'tree' | 'garden' | 'awards';

const PATH_META: Record<TreePathKey, { icon: IconName; color: string; href: string }> = {
  SELF_KNOWLEDGE: { icon: 'pulse', color: 'blue', href: '/mi-estado' },
  CARE_EXPRESSION: { icon: 'sparkle', color: 'gold', href: '/cuidarme' },
  ACCOMPANIMENT: { icon: 'heart', color: 'violet', href: '/explorar' },
};

const SPECIES: { value: TreeSpecies; labelKey: string; requirementKey: string }[] = [
  { value: 'bonsai', labelKey: 'tree.species.bonsai', requirementKey: 'tree.status.available' },
  {
    value: 'jacaranda',
    labelKey: 'tree.species.jacaranda',
    requirementKey: 'tree.requirement.oneTree',
  },
  { value: 'olive', labelKey: 'tree.species.olive', requirementKey: 'tree.requirement.oneTree' },
  {
    value: 'cherry',
    labelKey: 'tree.species.cherry',
    requirementKey: 'tree.requirement.threeTrees',
  },
];

const POTS: { value: TreePot; labelKey: string; requirementKey: string }[] = [
  { value: 'violet', labelKey: 'tree.pot.violet', requirementKey: 'tree.status.available' },
  {
    value: 'terracotta',
    labelKey: 'tree.pot.terracotta',
    requirementKey: 'tree.requirement.firstDrop',
  },
  { value: 'ivory', labelKey: 'tree.pot.ivory', requirementKey: 'tree.requirement.firstDrop' },
];

const DECORATIONS: {
  value: TreeDecoration;
  labelKey: string;
  requirementKey: string;
  symbol: string;
}[] = [
  {
    value: 'none',
    labelKey: 'tree.decoration.none',
    requirementKey: 'tree.status.available',
    symbol: '',
  },
  {
    value: 'flower',
    labelKey: 'tree.decoration.flower',
    requirementKey: 'tree.requirement.sevenDays',
    symbol: '✿ ✿ ✿',
  },
  {
    value: 'stones',
    labelKey: 'tree.decoration.stones',
    requirementKey: 'tree.requirement.thirtyFiveDrops',
    symbol: '● ● ●',
  },
  {
    value: 'butterfly',
    labelKey: 'tree.decoration.butterfly',
    requirementKey: 'tree.requirement.thirtyDays',
    symbol: '✦ ✿ ✦',
  },
];

function initialsOf(name?: string | null) {
  if (!name) return '?';
  return name.trim().slice(0, 2).toUpperCase();
}

export default function MiArbolPage() {
  const router = useRouter();
  const { t } = useI18n();
  const [character, setCharacter] = useState<CharacterSummary | null>(null);
  const [guest, setGuest] = useState(false);
  const [loading, setLoading] = useState(true);
  const [guideOpen, setGuideOpen] = useState(false);
  const [tree, setTree] = useState<TreeView | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<TreeTab>('tree');
  const [previewStage, setPreviewStage] = useState<number | null>(null);
  const [gardenPage, setGardenPage] = useState(0);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [customizing, setCustomizing] = useState(false);
  const [customizeError, setCustomizeError] = useState('');

  const [sheet, setSheet] = useState<{ title: string; rows: SheetRow[] } | null>(null);
  const [toast, setToast] = useState('');

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast((current) => (current === message ? '' : current)), 2400);
  }, []);

  const loadTree = useCallback(async () => {
    setError('');
    try {
      setTree(await getTree());
    } catch (err) {
      setError(err instanceof Error ? err.message : t('tree.error.load'));
    }
  }, [t]);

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
        if (res.ok) setCharacter(await res.json());
      } catch {
        /* el árbol se intenta cargar igualmente */
      } finally {
        setLoading(false);
      }
    };
    void verify();
  }, [router]);

  useEffect(() => {
    if (!loading && !guest) void loadTree();
  }, [loading, guest, loadTree]);

  useEffect(() => {
    if (!tree) return;
    setGardenPage((page) => Math.min(page, tree.garden.pages - 1));
  }, [tree]);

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
        router.push('/pulso');
        break;
      case 'tree':
        break;
      case 'help':
        router.push('/ayuda');
        break;
      default:
        notify(t('common.comingSoon'));
    }
  };

  const stageIndex = tree?.stage.reached ? tree.stage.index : 0;
  const stageLabel = tree?.stage.reached ? tree.stage.label : 'Semilla';
  const cycleDrops = tree?.cycle.drops ?? 0;
  const remaining = tree?.stage.nextDrops !== null && tree ? Math.max(0, tree.stage.nextDrops - cycleDrops) : 0;
  const progressPct = tree ? Math.round(tree.stage.progress * 100) : 0;
  const visibleGardenTrees = useMemo(() => {
    if (!tree) return [];
    const start = gardenPage * 9;
    return tree.garden.trees.slice(start, start + 9);
  }, [tree, gardenPage]);

  const chooseCustomization = async (input: {
    species?: TreeSpecies;
    pot?: TreePot;
    decoration?: TreeDecoration;
  }) => {
    if (!tree) return;
    setCustomizing(true);
    setCustomizeError('');
    try {
      const updated = await updateTreeCustomization(input);
      setTree(updated);
      notify(t('tree.toast.saved'));
    } catch (err) {
      setCustomizeError(err instanceof Error ? err.message : t('tree.error.save'));
    } finally {
      setCustomizing(false);
    }
  };

  const customizeModal = customizeOpen && tree ? (
    <div className="modal garden-customize49" role="dialog" aria-modal="true" aria-label={t('tree.customize.aria')}>
      <div className="modal-head">
        <div>
          <span className="diary-private">
            <Icon name="lock" /> {t('tree.onlyYou')}
          </span>
          <h2>{t('tree.customize.title')}</h2>
        </div>
        <button className="close" type="button" onClick={() => setCustomizeOpen(false)} aria-label={t('tree.customize.closeAria')}>
          <Icon name="x" />
        </button>
      </div>
      <p>{t('tree.customize.copy')}</p>

      {[
        {
          key: 'species' as const,
          labelKey: 'tree.customize.species',
          items: SPECIES,
          selected: tree.customization.species,
          allowed: tree.unlocks.species,
        },
        {
          key: 'pot' as const,
          labelKey: 'tree.customize.pot',
          items: POTS,
          selected: tree.customization.pot,
          allowed: tree.unlocks.pots,
        },
        {
          key: 'decoration' as const,
          labelKey: 'tree.customize.decoration',
          items: DECORATIONS,
          selected: tree.customization.decoration,
          allowed: tree.unlocks.decorations,
        },
      ].map((group) => (
        <fieldset className="customize-options49" key={group.key}>
          <legend>{t(group.labelKey)}</legend>
          {group.items.map((item) => {
            const allowed = (group.allowed as string[]).includes(item.value);
            const selected = group.selected === item.value;
            return (
              <button
                key={item.value}
                className={`customize-choice49${selected ? ' selected' : ''}`}
                type="button"
                disabled={!allowed || customizing}
                aria-pressed={selected}
                onClick={() => void chooseCustomization({ [group.key]: item.value })}
              >
                <b>{t(item.labelKey)}</b>
                <small>
                  {allowed
                    ? selected
                      ? t('tree.status.inUse')
                      : t('tree.status.available')
                    : t(item.requirementKey)}
                </small>
              </button>
            );
          })}
        </fieldset>
      ))}

      {customizeError ? (
        <p className="diary-error" role="alert">
          {customizeError}
        </p>
      ) : null}

      <button className="primary" type="button" onClick={() => setCustomizeOpen(false)} disabled={customizing}>
        {customizing ? t('tree.customize.saving') : t('tree.customize.done')}
      </button>
    </div>
  ) : null;

  if (guest) {
    return (
      <GuestPreview
        activeRoute="mood"
        title={t('guestPreview.tree.title')}
        copy={t('guestPreview.tree.copy')}
        muted={t('guestPreview.tree.muted')}
        top={<MiEspacioNav active="tree" />}
        returnTo="/mi-arbol"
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
      overlay={customizeModal}
      sheet={sheet ? <Sheet title={sheet.title} rows={sheet.rows} onClose={() => setSheet(null)} /> : null}
      rightRail={
        <RightRail
          summaryHidden={false}
          onToggleSummary={() => notify(t('tree.toast.private'))}
          onMood={() => router.push('/mi-estado')}
        />
      }
    >
      <section className="screen growth-screen tree-page">
        <MiEspacioNav active="tree" />
        <header className="tree-hero card space-description">
          <div>
            <span className="micro-label">{t('tree.badge')}</span>
            <h1>{t('tree.title')}</h1>
            <p>{t('tree.subtitle')}</p>
          </div>
          <button className="guide-btn" type="button" onClick={() => setGuideOpen(true)} aria-label={t('tree.guideAria')}>
            <Icon name="help" />
            <span>{t('tree.guide')}</span>
          </button>
        </header>

        {error ? (
          <div className="auth-error" role="alert">
            {error}
            <button className="text-link" type="button" onClick={() => void loadTree()} style={{ marginLeft: 8 }}>
              {t('common.retry')}
            </button>
          </div>
        ) : null}

        {loading && !tree ? <p className="muted small">{t('tree.loading')}</p> : null}

        {tree ? (
          <nav className="tree-tabs49" aria-label={t('tree.tabsAria')}>
            {[
              ['tree', 'tree.tab.tree'],
              ['garden', 'tree.tab.garden'],
              ['awards', 'tree.tab.awards'],
            ].map(([key, labelKey]) => (
              <button
                key={key}
                type="button"
                aria-pressed={tab === key}
                onClick={() => {
                  setTab(key as TreeTab);
                  setGardenPage(0);
                }}
              >
                {t(labelKey)}
              </button>
            ))}
          </nav>
        ) : null}

        {tree && tab === 'tree' ? (
          <>
            <section className="tree-dashboard card">
              <div className="tree-visual-wrap">
                <BonsaiArt
                  stage={previewStage ?? stageIndex}
                  species={tree.customization.species}
                  pot={tree.customization.pot}
                />
                <span className="tree-stage-badge">
                  {previewStage !== null && previewStage !== stageIndex ? t('tree.stage.preview') : t('tree.stage.current')}
                  <b>{previewStage !== null ? tree.stages[previewStage]?.label ?? stageLabel : stageLabel}</b>
                </span>
              </div>
              <div className="tree-progress">
                <p className="tree-counter49">
                  {t('tree.cycle.line', {
                    number: tree.cycle.number,
                    completed: t(
                      tree.cycle.completed === 1 ? 'tree.cycle.completed.one' : 'tree.cycle.completed.many',
                      { count: tree.cycle.completed },
                    ),
                    species: t(`tree.species.${tree.customization.species}`),
                  })}
                </p>
                <span className="micro-label">
                  {tree.stage.nextLabel ? t('tree.stage.next') : t('tree.stage.reached')}
                </span>
                <h2>{tree.stage.nextLabel ?? 'Frutos'}</h2>
                <p>
                  {cycleDrops > 0
                    ? t(cycleDrops === 1 ? 'tree.drops.earned.one' : 'tree.drops.earned.many', { count: cycleDrops })
                    : t('tree.drops.empty')}{' '}
                  {tree.stage.nextLabel ? (
                    <>
                      {t('tree.drops.remainingLead')}{' '}
                      <b>
                        {t(remaining === 1 ? 'tree.drops.remainingCount.one' : 'tree.drops.remainingCount.many', {
                          count: remaining,
                        })}
                      </b>{' '}
                      {t('tree.drops.remainingTail', { stage: tree.stage.nextLabel })}
                    </>
                  ) : (
                    t('tree.drops.complete')
                  )}
                </p>
                <div
                  className="big-progress"
                  role="progressbar"
                  aria-label={
                    tree.stage.nextLabel
                      ? t('tree.progress.aria', { from: stageLabel, to: tree.stage.nextLabel })
                      : t('tree.progress.ariaDone')
                  }
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={progressPct}
                >
                  <i style={{ width: progressPct + '%' }} />
                </div>
                <div className="progress-ends">
                  <span>{stageLabel}</span>
                  <span>
                    {tree.stage.nextLabel
                      ? t(remaining === 1 ? 'tree.progress.remaining.one' : 'tree.progress.remaining.many', {
                          count: remaining,
                        })
                      : t('tree.progress.continues')}
                  </span>
                  <span>{tree.stage.nextLabel ?? 'Frutos'}</span>
                </div>
                <p className="growth-days">
                  {tree.history.length > 0
                    ? t(tree.history.length === 1 ? 'tree.days.one' : 'tree.days.many', {
                        count: tree.history.length,
                      })
                    : t('tree.days.none')}
                </p>
                <div className="no-streak">
                  <Icon name="shield" /> {t('tree.noStreak')}
                </div>
                <p className="tree-total49">
                  {t('tree.total', {
                    drops: cycleDrops,
                    goal: tree.cycle.goal,
                    total: tree.totalDrops,
                  })}
                </p>
                <button className="secondary" type="button" onClick={() => setCustomizeOpen(true)}>
                  {t('tree.customize')}
                </button>
              </div>
            </section>

            <section className="daily-growth" aria-labelledby="dailyGrowthTitle">
              <div className="section-title">
                <div>
                  <h2 id="dailyGrowthTitle">{t('tree.today.title')}</h2>
                  <p>{t('tree.today.copy')}</p>
                </div>
              </div>
              <div className="drop-grid">
                {tree.today.paths.map((path) => {
                  const meta = PATH_META[path.key];
                  return (
                    <button
                      key={path.key}
                      type="button"
                      className={'drop-card' + (path.earned ? ' done' : '')}
                      onClick={() => router.push(meta.href)}
                    >
                      <span className={'drop-icon ' + meta.color}>
                        <Icon name={path.earned ? 'check' : meta.icon} />
                      </span>
                      <b>{t(`tree.path.${path.key}.label`)}</b>
                      <small>{t(`tree.path.${path.key}.hint`)}</small>
                      <em>{path.earned ? t('tree.today.earned') : t('tree.today.available')}</em>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="card stage-card">
              <div className="section-title">
                <div>
                  <h2>{t('tree.stages.title')}</h2>
                  <p>{t('tree.stages.copy')}</p>
                </div>
              </div>
              <div className="stage-track">
                {tree.stages.map((stage, index) => (
                  <button
                    key={stage.key}
                    type="button"
                    className={`stage-node ${index <= stageIndex ? 'done' : ''} ${index === stageIndex ? 'current' : ''} ${
                      previewStage === index ? 'previewing' : ''
                    }`}
                    aria-label={t('tree.stages.viewAria', { stage: stage.label })}
                    onClick={() => setPreviewStage((value) => (value === index ? null : index))}
                  >
                    <span>
                      <StageGlyph stage={index} />
                    </span>
                    <b>{stage.label}</b>
                    <small>
                      {t(
                        (index === 0 ? 0 : stage.drops) === 1
                          ? 'tree.stages.drops.one'
                          : 'tree.stages.drops.many',
                        { count: index === 0 ? 0 : stage.drops },
                      )}
                    </small>
                  </button>
                ))}
              </div>
            </section>

            <section className="tree-meaning card">
              <h2>{t('tree.meaning.title')}</h2>
              <p>{t('tree.meaning.copy')}</p>
              <p>{t('tree.meaning.private')}</p>
              <button className="secondary tree-capsule-cta" type="button" onClick={() => router.push('/mis-capsulas')}>
                {t('tree.meaning.cta')}
              </button>
              <p>{t('tree.meaning.cycle', { goal: tree.cycle.goal })}</p>
            </section>
          </>
        ) : null}

        {tree && tab === 'garden' ? (
          <section className="card garden49" aria-labelledby="gardenTitle49">
            <div className="chart-head">
              <div>
                <h2 id="gardenTitle49">{t('tree.garden.title')}</h2>
                <p>
                  {t('tree.garden.summary', {
                    completed: t(
                      tree.cycle.completed === 1 ? 'tree.garden.completed.one' : 'tree.garden.completed.many',
                      { count: tree.cycle.completed },
                    ),
                    drops: tree.totalDrops,
                  })}
                </p>
              </div>
              <button className="secondary" type="button" onClick={() => setCustomizeOpen(true)}>
                {t('tree.garden.customize')}
              </button>
            </div>
            <p>{t('tree.garden.copy')}</p>
            <div
              className="garden-decoration49"
              aria-label={t('tree.garden.decorationAria', {
                name: t(`tree.decoration.${tree.garden.decoration}`),
              })}
            >
              {DECORATIONS.find((item) => item.value === tree.garden.decoration)?.symbol ?? ''}
            </div>
            <div className="garden-grid49">
              {visibleGardenTrees.length ? (
                visibleGardenTrees.map((item) => (
                  <article className="garden-tree49" key={item.index}>
                    <BonsaiArt stage={7} species={item.species} pot={item.pot} />
                    <b>{item.label}</b>
                    <span>{t('tree.garden.completedLabel')}</span>
                  </article>
                ))
              ) : (
                <div className="empty-state">
                  <p>{t('tree.garden.empty')}</p>
                  <button className="secondary" type="button" onClick={() => setTab('tree')}>
                    {t('tree.garden.emptyCta')}
                  </button>
                </div>
              )}
            </div>
            <p className="garden-capacity49">
              {t('tree.garden.capacity', {
                space: tree.garden.spaceNumber,
                filled: tree.garden.spaceFilled,
                size: tree.garden.spaceSize,
              })}{' '}
              {tree.cycle.completed >= 3 ? t('tree.garden.expanded') : t('tree.garden.expandHint')}
            </p>
            {tree.garden.pages > 1 ? (
              <div className="garden-pagination49">
                <button
                  className="secondary"
                  type="button"
                  onClick={() => setGardenPage((page) => Math.max(0, page - 1))}
                  disabled={gardenPage === 0}
                >
                  {t('tree.garden.previous')}
                </button>
                <span>
                  {t('tree.garden.page', { page: gardenPage + 1, total: tree.garden.pages })}
                </span>
                <button
                  className="secondary"
                  type="button"
                  onClick={() => setGardenPage((page) => Math.min(tree.garden.pages - 1, page + 1))}
                  disabled={gardenPage === tree.garden.pages - 1}
                >
                  {t('tree.garden.next')}
                </button>
              </div>
            ) : null}
          </section>
        ) : null}

        {tree && tab === 'awards' ? (
          <section className="card awards49" aria-labelledby="awardsTitle49">
            <div className="chart-head">
              <div>
                <h2 id="awardsTitle49">{t('tree.awards.title')}</h2>
                <p>{t('tree.awards.copy')}</p>
              </div>
              <button className="secondary" type="button" onClick={() => setCustomizeOpen(true)}>
                {t('tree.awards.customize')}
              </button>
            </div>
            <div className="award-list49">
              {tree.achievements.map((award) => (
                <article className={`award49${award.unlocked ? ' unlocked' : ''}`} key={award.id}>
                  <span className="award-symbol49" aria-hidden>
                    {award.unlocked ? '✓' : '○'}
                  </span>
                  <div>
                    <h3>{award.title}</h3>
                    <p>{award.detail}</p>
                    <span className="award-status49">
                      {award.unlocked
                        ? t('tree.awards.unlocked')
                        : `${award.value} ${t('common.of')} ${award.goal} ${award.unit}`}
                    </span>
                    <progress max={award.goal} value={award.value} aria-label={award.title} />
                  </div>
                </article>
              ))}
            </div>
          </section>
        ) : null}


        {guideOpen ? (
          <div className="modal-layer">
            <Guide58Modal type="tree" onClose={() => setGuideOpen(false)} />
          </div>
        ) : null}
      </section>
    </WyFrame>
  );
}
