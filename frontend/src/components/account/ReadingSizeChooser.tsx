'use client';

import { useState } from 'react';
import { savePreferences, type Account, type AccountPreferences } from '@/lib/account';
import { useI18n } from '@/components/providers/I18nProvider';

const READING_SIZES: { value: AccountPreferences['readingSize']; labelKey: string }[] = [
  { value: 'NORMAL', labelKey: 'reading.normal' },
  { value: 'LARGE', labelKey: 'reading.large' },
  { value: 'LARGER', labelKey: 'reading.veryLarge' },
];

export default function ReadingSizeChooser({
  account,
  onSaved,
}: {
  account: Account;
  onSaved: (account: Account) => void;
}) {
  const { t } = useI18n();
  const [current, setCurrent] = useState<AccountPreferences['readingSize']>(
    account.preferences.readingSize,
  );
  const [saving, setSaving] = useState<AccountPreferences['readingSize'] | null>(null);

  const choose = async (value: AccountPreferences['readingSize']) => {
    if (value === current || saving) return;
    const previous = current;
    setCurrent(value);
    setSaving(value);

    const result = await savePreferences({ readingSize: value });
    setSaving(null);

    if (result.status !== 'ok') {
      setCurrent(previous);
      return;
    }

    onSaved({ ...account, preferences: { ...account.preferences, readingSize: value } });
    window.dispatchEvent(new CustomEvent('withyouly:reading-size', { detail: value }));
  };

  return (
    <>
      <div className="reading-choices" role="group" aria-label={t('reading.groupAria')}>
        {READING_SIZES.map((option) => (
          <button
            key={option.value}
            type="button"
            className={`secondary${current === option.value ? ' selected' : ''}`.trim()}
            aria-pressed={current === option.value}
            onClick={() => void choose(option.value)}
          >
            {t(option.labelKey)}
          </button>
        ))}
      </div>

      <article className="reading-example">
        <h2>{t('reading.exampleTitle')}</h2>
        <p className="post-text">
          {t('reading.exampleCopy')}
        </p>
        <p className="reading-comment-example">
          {t('reading.exampleComment')}
        </p>
      </article>
    </>
  );
}
