'use client';

import Icon from './Icon';
import { useI18n } from '@/components/providers/I18nProvider';

interface PrivacyMarkProps {
  label?: string;
  className?: string;
}

export default function PrivacyMark({ label, className }: PrivacyMarkProps) {
  const { t } = useI18n();
  const text = label ?? t('rail.onlyYou');
  return (
    <span
      className={`privacy-mark${className ? ` ${className}` : ''}`}
      role="img"
      aria-label={text}
      data-tooltip={text}
      tabIndex={0}
    >
      <Icon name="lock" />
    </span>
  );
}
