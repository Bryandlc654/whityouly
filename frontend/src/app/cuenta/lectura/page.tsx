'use client';

import SettingsPage from '@/components/account/SettingsPage';
import ReadingSizeChooser from '@/components/account/ReadingSizeChooser';
import { useI18n } from '@/components/providers/I18nProvider';

export default function ReadingSettingsPage() {
  const { t } = useI18n();

  return (
    <SettingsPage
      title={t('settings.reading')}
      copy={t('account.readingCopy')}
    >
      {(account, _character, reload) => (
        <ReadingSizeChooser account={account} onSaved={() => void reload()} />
      )}
    </SettingsPage>
  );
}
