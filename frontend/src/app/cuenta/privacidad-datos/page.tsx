'use client';

import SettingsPage from '@/components/account/SettingsPage';
import PrivacySection from '@/components/account/PrivacySection';
import DataExportSection from '@/components/account/DataExportSection';
import FilesSection from '@/components/account/FilesSection';
import DeleteAccountSection from '@/components/account/DeleteAccountSection';
import { useI18n } from '@/components/providers/I18nProvider';

export default function PrivacyDataPage() {
  const { t } = useI18n();

  return (
    <SettingsPage
      title={t('settings.privacyData')}
      copy={t('account.privacyDataCopy')}
    >
      {(account, character, reload) => (
        <>
          <PrivacySection
            settings={character?.privacySettings}
            onSaved={() => void reload()}
          />
          <DataExportSection />
          <FilesSection usage={account.usage} />
          <DeleteAccountSection account={account} onReload={reload} />
        </>
      )}
    </SettingsPage>
  );
}
