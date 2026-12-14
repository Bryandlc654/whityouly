import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  MAX_PASSWORD_LENGTH,
  PASSWORD_PATTERN,
  PASSWORD_PATTERN_MESSAGE,
} from '../../auth/dto/auth.dto';

import { COUNTRY_CODES, LANGUAGES } from '../../../common/i18n/locales';

const THEMES = ['light', 'dark', 'system'] as const;
const PALETTES = ['violet', 'ocean', 'forest', 'rose'] as const;
const READING_SIZES = ['NORMAL', 'LARGE', 'LARGER'] as const;

export class UpdatePreferencesDto {
  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  emailNotifications?: boolean;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  pushNotifications?: boolean;

  @ApiPropertyOptional({
    example: true,
    description: 'Avisos dentro de la aplicación, independientes de correo y push.',
  })
  @IsOptional()
  @IsBoolean()
  notificationsEnabled?: boolean;

  @ApiPropertyOptional({ enum: READING_SIZES, example: 'NORMAL' })
  @IsOptional()
  @IsIn(READING_SIZES, { message: `El tamaño de lectura debe ser uno de: ${READING_SIZES.join(', ')}` })
  readingSize?: (typeof READING_SIZES)[number];

  @ApiPropertyOptional({ enum: THEMES, example: 'dark' })
  @IsOptional()
  @IsIn(THEMES, { message: `El tema debe ser uno de: ${THEMES.join(', ')}` })
  theme?: (typeof THEMES)[number];

  @ApiPropertyOptional({ enum: PALETTES, example: 'ocean' })
  @IsOptional()
  @IsIn(PALETTES, { message: `La paleta debe ser una de: ${PALETTES.join(', ')}` })
  palette?: (typeof PALETTES)[number];

  @ApiPropertyOptional({ enum: LANGUAGES, example: 'es' })
  @IsOptional()
  @IsIn([...LANGUAGES], { message: `El idioma debe ser uno de: ${LANGUAGES.join(', ')}` })
  language?: (typeof LANGUAGES)[number];

  @ApiPropertyOptional({ enum: COUNTRY_CODES, example: 'PE' })
  @Transform(({ value }) => (typeof value === 'string' ? value.toUpperCase() : value))
  @IsOptional()
  @IsIn([...COUNTRY_CODES], { message: 'El país no es válido' })
  countryCode?: (typeof COUNTRY_CODES)[number];
}

export class ChangePasswordDto {
  @ApiProperty({ example: 'MiContraseñaActual1' })
  @IsString()
  @IsNotEmpty({ message: 'Indica tu contraseña actual' })
  @MaxLength(MAX_PASSWORD_LENGTH)
  currentPassword: string;

  @ApiProperty({ example: 'MiNuevaContraseña2' })
  @IsString()
  @MinLength(8, { message: 'La nueva contraseña debe tener al menos 8 caracteres' })
  @MaxLength(MAX_PASSWORD_LENGTH, { message: 'La contraseña no puede superar los 72 caracteres' })
  @Matches(PASSWORD_PATTERN, { message: PASSWORD_PATTERN_MESSAGE })
  newPassword: string;
}

export class RequestEmailChangeDto {
  @ApiProperty({ example: 'nuevo@correo.com' })
  @IsEmail({}, { message: 'El correo no es válido' })
  @MaxLength(254)
  newEmail: string;

  @ApiProperty({ description: 'Confirma que eres tú con tu contraseña actual.' })
  @IsString()
  @IsNotEmpty({ message: 'Indica tu contraseña actual' })
  @MaxLength(MAX_PASSWORD_LENGTH)
  currentPassword: string;
}

export class ConfirmEmailChangeDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  token: string;
}

export class DeleteAccountDto {
  @ApiProperty({ description: 'Confirma que eres tú con tu contraseña actual.' })
  @IsString()
  @IsNotEmpty({ message: 'Indica tu contraseña actual' })
  @MaxLength(MAX_PASSWORD_LENGTH)
  currentPassword: string;

  @ApiProperty({
    description: 'Escribe ELIMINAR en mayúsculas para confirmar.',
    example: 'ELIMINAR',
  })
  @IsString()
  @Type(() => String)
  @IsNotEmpty()
  confirmation?: string;
}
