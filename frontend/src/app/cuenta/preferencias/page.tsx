'use client';

import SettingsPage from '@/components/account/SettingsPage';
import PreferencesSection from '@/components/account/PreferencesSection';
import { useI18n } from '@/components/providers/I18nProvider';

export default function PreferencesPage() {
  const { t } = useI18n();

  return (
    <SettingsPage
      title={t('settings.preferences')}
      copy={t('settings.preferencesCopy')}
    >
      {(account, _character, reload) => (
        <PreferencesSection account={account} onSaved={() => void reload()} />
      )}
    </SettingsPage>
  );
}
