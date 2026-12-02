'use client';

import { useRef, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';

type CountryChoice = 'PE' | 'OTHER';

interface EmergencyResourcesProps {
  buttonClassName?: string;
}

export default function EmergencyResources({ buttonClassName = 'primary' }: EmergencyResourcesProps) {
  const { t } = useI18n();
  const [country, setCountry] = useState<CountryChoice>('PE');
  const resultRef = useRef<HTMLDivElement>(null);

  const showResources = () => {
    resultRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };

  return (
    <>
      <section className="card urgent">
        <h2>{t('safety.emergency.title')}</h2>
        <p>{t('safety.emergency.copy')}</p>
        <button className={buttonClassName} type="button" onClick={showResources}>
          {t('safety.emergency.show')}
        </button>
      </section>

      <section className="control-card card">
        <label htmlFor="helpCountry">{t('safety.emergency.country')}</label>
        <select
          id="helpCountry"
          value={country}
          onChange={(event) => setCountry(event.target.value as CountryChoice)}
        >
          <option value="PE">{t('safety.emergency.countryPeru')}</option>
          <option value="OTHER">{t('safety.emergency.countryOther')}</option>
        </select>

        <div ref={resultRef} className="resource-result">
          {country === 'PE' ? (
            <>
              <b>{t('safety.emergency.peruTitle')}</b>
              <p>{t('safety.emergency.peruCopy')}</p>
              <a
                className="text-link"
                href="https://www.gob.pe/555"
                target="_blank"
                rel="noopener noreferrer"
              >
                {t('safety.emergency.peruLink')}
              </a>
            </>
          ) : (
            <>
              <b>{t('safety.emergency.otherTitle')}</b>
              <p>{t('safety.emergency.otherCopy')}</p>
            </>
          )}
        </div>
      </section>
    </>
  );
}
