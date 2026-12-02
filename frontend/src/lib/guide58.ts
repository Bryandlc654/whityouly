// Contenido de las guías de v58 (guideContent). Los textos visibles viven en
// `lib/i18n/extras/auth.ts`; aquí solo se conservan los iconos y el orden.
export interface Guide58 {
  titleKey: string;
  steps: { icon: string; titleKey: string; textKey: string }[];
}

export type Guide58Key = 'emotion' | 'tree' | 'support' | 'audio' | 'capsule' | 'diary' | 'summary';

export const GUIDES58: Record<Guide58Key, Guide58> = {
  emotion: {
    titleKey: 'guide.emotion.title',
    steps: [
      { icon: '🙂', titleKey: 'guide.emotion.step1.title', textKey: 'guide.emotion.step1.text' },
      { icon: '1–10', titleKey: 'guide.emotion.step2.title', textKey: 'guide.emotion.step2.text' },
      { icon: '🧭', titleKey: 'guide.emotion.step3.title', textKey: 'guide.emotion.step3.text' },
      { icon: '📊', titleKey: 'guide.emotion.step4.title', textKey: 'guide.emotion.step4.text' },
    ],
  },
  tree: {
    titleKey: 'guide.tree.title',
    steps: [
      { icon: '💧', titleKey: 'guide.tree.step1.title', textKey: 'guide.tree.step1.text' },
      { icon: '🌳', titleKey: 'guide.tree.step2.title', textKey: 'guide.tree.step2.text' },
      { icon: '🌼', titleKey: 'guide.tree.step3.title', textKey: 'guide.tree.step3.text' },
      { icon: '🤍', titleKey: 'guide.tree.step4.title', textKey: 'guide.tree.step4.text' },
    ],
  },
  support: {
    titleKey: 'guide.support.title',
    steps: [
      { icon: '🫶', titleKey: 'guide.support.step1.title', textKey: 'guide.support.step1.text' },
      { icon: '⏱', titleKey: 'guide.support.step2.title', textKey: 'guide.support.step2.text' },
      { icon: '📖', titleKey: 'guide.support.step3.title', textKey: 'guide.support.step3.text' },
      { icon: '🛟', titleKey: 'guide.support.step4.title', textKey: 'guide.support.step4.text' },
    ],
  },
  audio: {
    titleKey: 'guide.audio.title',
    steps: [
      { icon: '🎙', titleKey: 'guide.audio.step1.title', textKey: 'guide.audio.step1.text' },
      { icon: '👤', titleKey: 'guide.audio.step2.title', textKey: 'guide.audio.step2.text' },
      { icon: '📝', titleKey: 'guide.audio.step3.title', textKey: 'guide.audio.step3.text' },
      { icon: '🛡', titleKey: 'guide.audio.step4.title', textKey: 'guide.audio.step4.text' },
    ],
  },
  capsule: {
    titleKey: 'guide.capsule.title',
    steps: [
      { icon: '✉', titleKey: 'guide.capsule.step1.title', textKey: 'guide.capsule.step1.text' },
      { icon: '📅', titleKey: 'guide.capsule.step2.title', textKey: 'guide.capsule.step2.text' },
      { icon: '🔔', titleKey: 'guide.capsule.step3.title', textKey: 'guide.capsule.step3.text' },
      { icon: '🔒', titleKey: 'guide.capsule.step4.title', textKey: 'guide.capsule.step4.text' },
    ],
  },
  diary: {
    titleKey: 'guide.diary.title',
    steps: [
      { icon: '📝', titleKey: 'guide.diary.step1.title', textKey: 'guide.diary.step1.text' },
      { icon: '🙂', titleKey: 'guide.diary.step2.title', textKey: 'guide.diary.step2.text' },
      { icon: '📖', titleKey: 'guide.diary.step3.title', textKey: 'guide.diary.step3.text' },
      { icon: '🔒', titleKey: 'guide.diary.step4.title', textKey: 'guide.diary.step4.text' },
    ],
  },
  summary: {
    titleKey: 'guide.summary.title',
    steps: [
      { icon: '📖', titleKey: 'guide.summary.step1.title', textKey: 'guide.summary.step1.text' },
      { icon: '📅', titleKey: 'guide.summary.step2.title', textKey: 'guide.summary.step2.text' },
      { icon: '🔒', titleKey: 'guide.summary.step3.title', textKey: 'guide.summary.step3.text' },
    ],
  },
};
