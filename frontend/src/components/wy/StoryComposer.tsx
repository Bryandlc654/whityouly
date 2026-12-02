'use client';

import Icon from './Icon';
import StoryForm, { type StoryDraftSeed } from './StoryForm';
import { useI18n } from '@/components/providers/I18nProvider';
import type { MyStory } from '@/lib/stories';

interface Props {
  onClose: () => void;
  onCreated: (story: MyStory, published: boolean) => void;
  initialDraft?: StoryDraftSeed;
}

/**
 * Envoltorio en modal del formulario de publicación. El feed y Mis relatos
 * abren el mismo flujo de publicación encima del contenido.
 */
export default function StoryComposer({ onClose, onCreated, initialDraft }: Props) {
  const { t } = useI18n();

  return (
    <div
      className="modal compose-studio-modal"
      role="dialog"
      aria-modal="true"
      aria-label={t('share.title')}
    >
      <div className="modal-head">
        <div>
          <h2>{t('create.title')}</h2>
          <p>{t('storyDetail.composerSubtitle')}</p>
        </div>
        <button className="close" type="button" onClick={onClose} aria-label={t('common.close')}>
          <Icon name="x" />
        </button>
      </div>
      <StoryForm onCreated={onCreated} onCancel={onClose} initialDraft={initialDraft} />
    </div>
  );
}
