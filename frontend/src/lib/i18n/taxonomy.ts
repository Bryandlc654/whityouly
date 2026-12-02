import type { Language } from './messages';

/**
 * Etiquetas visibles de la taxonomía (categorías, emociones, etiquetas e
 * intereses). Los valores canónicos que viajan a la API siguen siendo los
 * nombres en español: esta capa solo traduce lo que se muestra.
 */
export type TaxonomyKind = 'category' | 'emotion' | 'tag' | 'interest';

const CATEGORIES: Record<string, string> = {
  Amistad: 'Friendship',
  Ansiedad: 'Anxiety',
  Aprendizaje: 'Learning',
  Autoestima: 'Self-esteem',
  Cambio: 'Change',
  Esperanza: 'Hope',
  Familia: 'Family',
  Gratitud: 'Gratitude',
  'Mi día a día': 'Everyday life',
  Pareja: 'Relationship',
  Pérdida: 'Loss',
  'Pérdidas y cambios': 'Loss and change',
  Relaciones: 'Relationships',
  'Relación conmigo': 'Relationship with myself',
  Salud: 'Health',
  Soledad: 'Loneliness',
  Trabajo: 'Work',
  'Trabajo y estudios': 'Work and studies',
};

const EMOTIONS: Record<string, string> = {
  Alegría: 'Joy',
  Ansiedad: 'Anxiety',
  Calma: 'Calm',
  Cansancio: 'Tiredness',
  Enojo: 'Anger',
  Esperanza: 'Hope',
  Gratitud: 'Gratitude',
  Ira: 'Rage',
  Miedo: 'Fear',
  Motivado: 'Motivated',
  Neutral: 'Neutral',
  Soledad: 'Loneliness',
  Tristeza: 'Sadness',
};

const TAGS: Record<string, string> = {
  Amistad: 'Friendship',
  Autoestima: 'Self-esteem',
  Cambio: 'Change',
  Duelo: 'Grief',
  Estudios: 'Studies',
  Familia: 'Family',
  Pareja: 'Relationship',
  Pérdida: 'Loss',
  Superación: 'Overcoming',
  Trabajo: 'Work',
};

const INTERESTS: Record<string, string> = {
  Ajedrez: 'Chess',
  Arte: 'Art',
  Astronomía: 'Astronomy',
  Café: 'Coffee',
  Caligrafía: 'Calligraphy',
  Ciclismo: 'Cycling',
  Cine: 'Cinema',
  Cocina: 'Cooking',
  Cómic: 'Comics',
  Danza: 'Dance',
  Dibujo: 'Drawing',
  Escritura: 'Writing',
  Fotografía: 'Photography',
  Historia: 'History',
  Idiomas: 'Languages',
  Jardinería: 'Gardening',
  Lectura: 'Reading',
  Mascotas: 'Pets',
  Meditación: 'Meditation',
  Música: 'Music',
  Nadar: 'Swimming',
  Naturaleza: 'Nature',
  Panadería: 'Baking',
  Pintura: 'Painting',
  Senderismo: 'Hiking',
  Teatro: 'Theatre',
  Viajes: 'Travel',
  Videojuegos: 'Video games',
  Voluntariado: 'Volunteering',
  Yoga: 'Yoga',
};

const MAPS: Record<TaxonomyKind, Record<string, string>> = {
  category: CATEGORIES,
  emotion: EMOTIONS,
  tag: TAGS,
  interest: INTERESTS,
};

/**
 * Devuelve la etiqueta visible de un nombre canónico de taxonomía. En español
 * (idioma por defecto) devuelve exactamente el nombre original y, si no hay
 * traducción, también.
 */
export function taxonomyLabel(language: Language, kind: TaxonomyKind, name: string): string {
  if (language !== 'en') return name;
  return MAPS[kind][name] ?? name;
}
