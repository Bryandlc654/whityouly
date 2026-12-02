'use client';

import { useState } from 'react';
import Icon from './Icon';
import { useI18n } from '@/components/providers/I18nProvider';
import type { GuideContent } from '@/lib/guideContent';

interface Props {
  guide: GuideContent;
  onClose: () => void;
  onShowChoices?: () => void;
}

export default function GuideModal({ guide, onClose, onShowChoices }: Props) {
  const { t } = useI18n();
  const [index, setIndex] = useState(0);
  const step = guide.steps[index];
  const last = index === guide.steps.length - 1;

  return (
    <div className="modal guide-modal" role="dialog" aria-modal="true" aria-labelledby="guideTitle">
      <div className="modal-head">
        <div>
          <span className="micro-label">{t('guide.quick')}</span>
          <h2 id="guideTitle">{guide.title}</h2>
          <p>{guide.intro}</p>
        </div>
        <button className="close" type="button" onClick={onClose} aria-label={t('common.close')}>
          <Icon name="x" />
        </button>
      </div>

      {step.image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={step.image} alt="" className="guide-illustration" />
      ) : null}

      <div className="guide-modal-step">
        <span className="guide-modal-icon">
          <Icon name={step.icon} />
        </span>
        <div>
          <h3>{step.title}</h3>
          <p>{step.text}</p>
        </div>
      </div>

      <div className="guide-dots" aria-hidden>
        {guide.steps.map((item, dotIndex) => (
          <i key={item.title} className={dotIndex === index ? 'active' : undefined} />
        ))}
      </div>

      {onShowChoices ? (
        <button className="intro-start54" type="button" onClick={onShowChoices}>
          {t('guide.showChoices')}
        </button>
      ) : null}

      <div className="modal-actions guide-modal-actions">
        <button className="ghost" type="button" onClick={onClose}>
          {t('guide.skip')}
        </button>
        <div>
          {index > 0 ? (
            <button className="secondary" type="button" onClick={() => setIndex((value) => value - 1)}>
              {t('common.previous')}
            </button>
          ) : null}
          <button
            className="primary"
            type="button"
            onClick={() => {
              if (last) onClose();
              else setIndex((value) => value + 1);
            }}
          >
            {last ? t('guide.done') : t('common.next')}
          </button>
        </div>
      </div>
    </div>
  );
}
