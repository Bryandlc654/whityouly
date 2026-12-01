'use client';

import SettingsPage from '@/components/account/SettingsPage';
import ContentControlsSection from '@/components/account/ContentControlsSection';
import ContentPreferencesSection from '@/components/account/ContentPreferencesSection';
import { useI18n } from '@/components/providers/I18nProvider';

export default function ContentControlsPage() {
  const { t } = useI18n();

  return (
    <SettingsPage
      title={t('settings.content')}
      copy={t('account.contentCopy')}
    >
      {() => (
        <>
          <ContentControlsSection />
          <ContentPreferencesSection />
        </>
      )}
    </SettingsPage>
  );
}
