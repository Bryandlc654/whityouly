'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Icon from './Icon';
import { useI18n } from '@/components/providers/I18nProvider';

type MiEspacioSection = 'diary' | 'mood' | 'care' | 'tree' | 'capsules';

interface Props {
  active?: MiEspacioSection | null;
}

const ITEMS: {
  id: MiEspacioSection;
  labelKey: string;
  icon: 'book' | 'pulse' | 'heart' | 'bonsai' | 'clock';
  href: string;
}[] = [
  { id: 'diary', labelKey: 'spaceNav.diary', icon: 'book', href: '/mi-diario' },
  { id: 'mood', labelKey: 'spaceNav.mood', icon: 'pulse', href: '/mi-estado' },
  { id: 'care', labelKey: 'spaceNav.care', icon: 'heart', href: '/cuidarme' },
  { id: 'tree', labelKey: 'spaceNav.tree', icon: 'bonsai', href: '/mi-arbol' },
  { id: 'capsules', labelKey: 'spaceNav.capsules', icon: 'clock', href: '/mis-capsulas' },
];

export default function MiEspacioNav({ active }: Props) {
  const router = useRouter();
  const { t } = useI18n();
  const navRef = useRef<HTMLElement | null>(null);

  // En móvil la fila se desplaza en horizontal: la sección activa debe quedar
  // visible, no fuera del borde derecho.
  useEffect(() => {
    const current = navRef.current?.querySelector<HTMLButtonElement>('button.active');
    current?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [active]);

  return (
    <nav
      ref={navRef}
      className="emotion-nav diary-nav mi-space-nav"
      aria-label={t('spaceNav.aria')}
    >
      {ITEMS.map((item) => {
        const current = active === item.id;
        return (
          <button
            key={item.id}
            className={current ? 'active' : undefined}
            type="button"
            aria-current={current ? 'page' : undefined}
            onClick={() => router.push(item.href)}
          >
            <Icon name={item.icon} />
            <span>{t(item.labelKey)}</span>
          </button>
        );
      })}
    </nav>
  );
}
