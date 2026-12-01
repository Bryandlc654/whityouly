'use client';

import SettingsPage from '@/components/account/SettingsPage';
import SecuritySection from '@/components/account/SecuritySection';
import SessionsSection from '@/components/account/SessionsSection';
import { useI18n } from '@/components/providers/I18nProvider';

export default function SecurityPage() {
  const { t } = useI18n();

  return (
    <SettingsPage
      title={t('settings.security')}
      copy={t('account.securityCopy')}
    >
      {(account) => (
        <>
          <SecuritySection account={account} />
          <SessionsSection />
        </>
      )}
    </SettingsPage>
  );
}
