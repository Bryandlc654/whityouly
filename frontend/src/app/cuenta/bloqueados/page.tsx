'use client';

import SettingsPage from '@/components/account/SettingsPage';
import ContentPreferencesSection from '@/components/account/ContentPreferencesSection';
import { useI18n } from '@/components/providers/I18nProvider';

export default function BlockedUsersPage() {
  const { t } = useI18n();

  return (
    <SettingsPage
      title={t('settings.blocked')}
      copy={t('account.blockedCopy')}
    >
      {() => <ContentPreferencesSection emptyVariant="card" />}
    </SettingsPage>
  );
}
