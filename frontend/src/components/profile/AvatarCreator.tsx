'use client';

import Image from 'next/image';
import Icon from '@/components/wy/Icon';
import {
  AVATAR_ACCESSORIES,
  AVATAR_BACKGROUNDS,
  AVATAR_HAIR_COLORS,
  AVATAR_HAIR_STYLES,
  AVATAR_OUTFIT_COLORS,
  AVATAR_OUTFIT_STYLES,
  AVATAR_SKIN_TONES,
  avatarConfigToUrl,
  type AvatarConfig,
} from '@/lib/avatar-creator';
import { useI18n } from '@/components/providers/I18nProvider';

interface Props {
  config: AvatarConfig;
  busy?: boolean;
  onChange: (config: AvatarConfig) => void;
  onApply: () => void;
  onCancel: () => void;
  onRandomize: () => void;
}

interface OptionGroupProps {
  label: string;
  selected: string;
  children: React.ReactNode;
}

function OptionGroup({ label, selected, children }: OptionGroupProps) {
  return (
    <div className="avatar-creator-group">
      <div className="avatar-creator-label">
        <span>{label}</span>
        <strong>{selected}</strong>
      </div>
      <div className="avatar-creator-options">{children}</div>
    </div>
  );
}

type Translate = (key: string, vars?: Record<string, string | number>) => string;

/**
 * Etiqueta visible de una opción del creador. Las claves viven en el
 * diccionario y el `id` sigue siendo el valor guardado en la URL del avatar.
 */
function optionLabel<T extends readonly { id: string; label: string }[]>(
  t: Translate,
  group: string,
  options: T,
  id: string,
): string {
  const fallback = options.find((item) => item.id === id)?.label ?? '';
  const key = `avatar.option.${group}.${id}`;
  const value = t(key);
  return value === key ? fallback : value;
}

export default function AvatarCreator({
  config,
  busy,
  onChange,
  onApply,
  onCancel,
  onRandomize,
}: Props) {
  const { t } = useI18n();
  const previewUrl = avatarConfigToUrl(config);

  return (
    <div className="avatar-creator" aria-label={t('avatar.creatorAria')}>
      <div className="avatar-creator-preview">
        <Image
          src={previewUrl}
          alt={t('avatar.previewAlt')}
          width={112}
          height={112}
          unoptimized
        />
        <span className="hint">{t('avatar.previewHint')}</span>
      </div>

      <div className="avatar-creator-controls">
        <OptionGroup
          label={t('avatar.group.skin')}
          selected={optionLabel(t, 'skin', AVATAR_SKIN_TONES, config.skin)}
        >
          {AVATAR_SKIN_TONES.map((tone) => (
            <button
              key={tone.id}
              type="button"
              className={`avatar-swatch${config.skin === tone.id ? ' active' : ''}`}
              style={{ background: tone.color }}
              aria-label={t('avatar.aria.skinOption', {
                name: optionLabel(t, 'skin', AVATAR_SKIN_TONES, tone.id),
              })}
              aria-pressed={config.skin === tone.id}
              title={optionLabel(t, 'skin', AVATAR_SKIN_TONES, tone.id)}
              onClick={() => onChange({ ...config, skin: tone.id })}
              disabled={busy}
            />
          ))}
        </OptionGroup>

        <OptionGroup
          label={t('avatar.group.hair')}
          selected={optionLabel(t, 'hair', AVATAR_HAIR_STYLES, config.hair)}
        >
          {AVATAR_HAIR_STYLES.map((style) => (
            <button
              key={style.id}
              type="button"
              className={`avatar-creator-option${config.hair === style.id ? ' active' : ''}`}
              aria-pressed={config.hair === style.id}
              onClick={() => onChange({ ...config, hair: style.id })}
              disabled={busy}
            >
              {optionLabel(t, 'hair', AVATAR_HAIR_STYLES, style.id)}
            </button>
          ))}
        </OptionGroup>

        <OptionGroup
          label={t('avatar.group.hairColor')}
          selected={optionLabel(t, 'hairColor', AVATAR_HAIR_COLORS, config.hairColor)}
        >
          {AVATAR_HAIR_COLORS.map((tone) => (
            <button
              key={tone.id}
              type="button"
              className={`avatar-swatch${config.hairColor === tone.id ? ' active' : ''}`}
              style={{ background: tone.color }}
              aria-label={t('avatar.aria.hairColorOption', {
                name: optionLabel(t, 'hairColor', AVATAR_HAIR_COLORS, tone.id),
              })}
              aria-pressed={config.hairColor === tone.id}
              title={optionLabel(t, 'hairColor', AVATAR_HAIR_COLORS, tone.id)}
              onClick={() => onChange({ ...config, hairColor: tone.id })}
              disabled={busy}
            />
          ))}
        </OptionGroup>

        <OptionGroup
          label={t('avatar.group.outfit')}
          selected={optionLabel(t, 'outfit', AVATAR_OUTFIT_STYLES, config.outfit)}
        >
          {AVATAR_OUTFIT_STYLES.map((style) => (
            <button
              key={style.id}
              type="button"
              className={`avatar-creator-option${config.outfit === style.id ? ' active' : ''}`}
              aria-pressed={config.outfit === style.id}
              onClick={() => onChange({ ...config, outfit: style.id })}
              disabled={busy}
            >
              {optionLabel(t, 'outfit', AVATAR_OUTFIT_STYLES, style.id)}
            </button>
          ))}
        </OptionGroup>

        <OptionGroup
          label={t('avatar.group.outfitColor')}
          selected={optionLabel(t, 'outfitColor', AVATAR_OUTFIT_COLORS, config.outfitColor)}
        >
          {AVATAR_OUTFIT_COLORS.map((tone) => (
            <button
              key={tone.id}
              type="button"
              className={`avatar-swatch${config.outfitColor === tone.id ? ' active' : ''}`}
              style={{ background: tone.color }}
              aria-label={t('avatar.aria.outfitColorOption', {
                name: optionLabel(t, 'outfitColor', AVATAR_OUTFIT_COLORS, tone.id),
              })}
              aria-pressed={config.outfitColor === tone.id}
              title={optionLabel(t, 'outfitColor', AVATAR_OUTFIT_COLORS, tone.id)}
              onClick={() => onChange({ ...config, outfitColor: tone.id })}
              disabled={busy}
            />
          ))}
        </OptionGroup>

        <OptionGroup
          label={t('avatar.group.background')}
          selected={optionLabel(t, 'background', AVATAR_BACKGROUNDS, config.background)}
        >
          {AVATAR_BACKGROUNDS.map((background) => (
            <button
              key={background.id}
              type="button"
              className={`avatar-swatch${config.background === background.id ? ' active' : ''}`}
              style={{
                background: `linear-gradient(135deg, ${background.from}, ${background.to})`,
              }}
              aria-label={t('avatar.aria.backgroundOption', {
                name: optionLabel(t, 'background', AVATAR_BACKGROUNDS, background.id),
              })}
              aria-pressed={config.background === background.id}
              title={optionLabel(t, 'background', AVATAR_BACKGROUNDS, background.id)}
              onClick={() => onChange({ ...config, background: background.id })}
              disabled={busy}
            />
          ))}
        </OptionGroup>

        <OptionGroup
          label={t('avatar.group.accessory')}
          selected={optionLabel(t, 'accessory', AVATAR_ACCESSORIES, config.accessory)}
        >
          {AVATAR_ACCESSORIES.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`avatar-creator-option${config.accessory === item.id ? ' active' : ''}`}
              aria-pressed={config.accessory === item.id}
              onClick={() => onChange({ ...config, accessory: item.id })}
              disabled={busy}
            >
              {optionLabel(t, 'accessory', AVATAR_ACCESSORIES, item.id)}
            </button>
          ))}
        </OptionGroup>

        <div className="avatar-creator-actions">
          <button className="ghost" type="button" onClick={onRandomize} disabled={busy}>
            <Icon name="sparkle" /> {t('avatar.randomize')}
          </button>
          <div>
            <button className="ghost" type="button" onClick={onCancel} disabled={busy}>
              {t('common.cancel')}
            </button>
            <button className="primary" type="button" onClick={onApply} disabled={busy}>
              {t('avatar.apply')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
