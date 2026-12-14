import { createHash } from 'node:crypto';
import { env } from '../../config/env';

export interface TranslatedStory {
  title: string;
  content: string;
  /** Contenidos traducidos de cada etapa, en el mismo orden que el relato. */
  stages?: string[];
}

export interface StoredTranslation extends TranslatedStory {
  sourceHash: string;
  translatedAt: string;
}

interface TranslateInput {
  title: string;
  content: string;
  /** Contenidos de todas las etapas (la apertura en el índice 0). */
  stages?: string[];
  sourceLanguage: string;
  targetLanguage?: string;
}

interface TranslateTextsInput {
  texts: string[];
  sourceLanguage: string;
  targetLanguage?: string;
}

const MYMEMORY_CHUNK = 450;
const MAX_STORED_TRANSLATION_FIELDS = 20000;

// Cupo diario en memoria por proceso: evita que un abuso o un bucle agoten la
// cuota de un proveedor de pago. Se reinicia con el día UTC.
let budgetDay = '';
let budgetUsed = 0;

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function reserveChars(chars: number): boolean {
  const day = todayUtc();
  if (day !== budgetDay) {
    budgetDay = day;
    budgetUsed = 0;
  }
  if (chars <= 0) return true;
  if (budgetUsed + chars > env.translation.dailyCharLimit) return false;
  budgetUsed += chars;
  return true;
}

function releaseChars(chars: number): void {
  budgetUsed = Math.max(0, budgetUsed - chars);
}

/** Solo para pruebas: reinicia el cupo diario en memoria. */
export function resetTranslationBudgetForTests(): void {
  budgetDay = '';
  budgetUsed = 0;
}

/** Huella del texto origen: invalida la caché si cambia título, contenido o idioma. */
export function translationSourceHash(input: {
  title: string;
  content: string;
  stages?: string[];
  sourceLanguage: string;
  targetLanguage: string;
}): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        'withyouly-translation-v2',
        input.sourceLanguage,
        input.targetLanguage,
        input.title,
        input.content,
        ...(input.stages ?? []),
      ]),
    )
    .digest('hex');
}

/** Indica si una entrada guardada corresponde al origen actual y no ha caducado. */
export function isTranslationEntryFresh(
  value: unknown,
  sourceHash: string,
  now = Date.now(),
): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (record.sourceHash !== sourceHash) return false;
  if (typeof record.translatedAt !== 'string') return false;
  const translatedAt = Date.parse(record.translatedAt);
  if (!Number.isFinite(translatedAt)) return false;
  if (env.translation.cacheTtlMs <= 0) return false;
  const age = now - translatedAt;
  return age <= env.translation.cacheTtlMs;
}

/**
 * Devuelve solo `{ title, content }` por idioma. La caché guarda metadatos
 * internos (hash, fecha) que no deben salir en las respuestas de la API.
 */
export function publicTranslations(value: unknown): Record<string, TranslatedStory> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const result: Record<string, TranslatedStory> = {};
  for (const [language, translation] of Object.entries(value as Record<string, unknown>)) {
    if (!translation || typeof translation !== 'object' || Array.isArray(translation)) continue;
    const record = translation as Record<string, unknown>;
    if (typeof record.title !== 'string' || typeof record.content !== 'string') continue;
    const clean: TranslatedStory = {
      title: record.title.slice(0, MAX_STORED_TRANSLATION_FIELDS),
      content: record.content.slice(0, MAX_STORED_TRANSLATION_FIELDS),
    };
    if (Array.isArray(record.stages)) {
      const stages = record.stages
        .filter((item): item is string => typeof item === 'string')
        .slice(0, 200)
        .map((item) => item.slice(0, MAX_STORED_TRANSLATION_FIELDS));
      if (stages.length > 0) clean.stages = stages;
    }
    result[language] = clean;
  }
  return Object.keys(result).length > 0 ? result : null;
}

function decodeEntities(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), env.translation.timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function splitForMyMemory(text: string): string[] {
  const paragraphs = text.split(/\n{2,}/);
  const chunks: string[] = [];

  for (const paragraph of paragraphs) {
    const trimmed = paragraph.trim();
    if (!trimmed) continue;
    if (trimmed.length <= MYMEMORY_CHUNK) {
      chunks.push(trimmed);
      continue;
    }

    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      if (`${current} ${word}`.trim().length > MYMEMORY_CHUNK && current) {
        chunks.push(current.trim());
        current = word;
      } else {
        current = `${current} ${word}`.trim();
      }
    }
    if (current) chunks.push(current.trim());
  }

  return chunks;
}

async function translateWithMyMemory(
  texts: string[],
  sourceLanguage: string,
  targetLanguage: string,
): Promise<string[]> {
  const result: string[] = [];

  for (const text of texts) {
    const chunks = splitForMyMemory(text);
    const translatedChunks: string[] = [];

    for (const chunk of chunks) {
      const url = new URL('https://api.mymemory.translated.net/get');
      url.searchParams.set('q', chunk);
      url.searchParams.set('langpair', `${sourceLanguage}|${targetLanguage}`);
      const response = await fetchWithTimeout(url.toString(), { method: 'GET' });
      if (!response.ok) throw new Error(`MyMemory respondió ${response.status}`);
      const body = (await response.json()) as {
        responseData?: { translatedText?: string };
      };
      const translated = body.responseData?.translatedText;
      if (!translated) throw new Error('MyMemory no devolvió traducción');
      translatedChunks.push(decodeEntities(translated));
    }

    result.push(translatedChunks.join(' '));
  }

  return result;
}

async function translateWithDeepL(
  texts: string[],
  sourceLanguage: string,
  targetLanguage: string,
): Promise<string[]> {
  if (!env.translation.apiKey) throw new Error('Falta TRANSLATION_API_KEY para DeepL');
  const endpoint =
    env.translation.apiUrl ||
    (env.translation.apiKey.endsWith(':fx')
      ? 'https://api-free.deepl.com/v2/translate'
      : 'https://api.deepl.com/v2/translate');

  const body = new URLSearchParams();
  body.set('source_lang', sourceLanguage.toUpperCase());
  body.set('target_lang', targetLanguage.toUpperCase());
  for (const text of texts) body.append('text', text);

  const response = await fetchWithTimeout(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `DeepL-Auth-Key ${env.translation.apiKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  });
  if (!response.ok) throw new Error(`DeepL respondió ${response.status}`);
  const payload = (await response.json()) as { translations?: { text?: string }[] };
  return (payload.translations ?? []).map((item) => item.text ?? '');
}

async function translateWithFake(
  texts: string[],
  _sourceLanguage: string,
  targetLanguage: string,
): Promise<string[]> {
  return texts.map((text) => `[${targetLanguage}] ${text}`);
}

async function translateWithOpenAI(
  texts: string[],
  sourceLanguage: string,
  targetLanguage: string,
): Promise<string[]> {
  if (!env.translation.apiKey) throw new Error('Falta TRANSLATION_API_KEY para OpenAI');
  const endpoint = env.translation.apiUrl || 'https://api.openai.com/v1/chat/completions';

  const response = await fetchWithTimeout(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.translation.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: env.translation.model,
      temperature: 0.2,
      messages: [
        {
          role: 'system',
          content:
            'You are a literary translator. Translate the user JSON values from ' +
            `${sourceLanguage} to ${targetLanguage}. Keep tone, paragraph breaks and meaning. ` +
            'Return only a JSON array of translated strings in the same order, without markdown.',
        },
        { role: 'user', content: JSON.stringify(texts) },
      ],
    }),
  });
  if (!response.ok) throw new Error(`OpenAI respondió ${response.status}`);
  const payload = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const raw = payload.choices?.[0]?.message?.content ?? '';
  const cleaned = raw.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const parsed = JSON.parse(cleaned) as unknown;
  if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== 'string')) {
    throw new Error('OpenAI devolvió un formato inesperado');
  }
  return parsed as string[];
}

/**
 * Traduce una lista de textos en una sola llamada al proveedor. Devuelve null
 * si no hay proveedor, el idioma ya es destino o se supera algún límite.
 */
export async function translateTexts({
  texts,
  sourceLanguage,
  targetLanguage = env.translation.targetLanguage,
}: TranslateTextsInput): Promise<string[] | null> {
  if (env.translation.provider === 'none') return null;
  if (sourceLanguage === targetLanguage) return null;
  if (texts.length === 0) return null;
  const cleaned = texts.map((item) => item.trim());
  if (cleaned.some((item) => !item)) return null;

  const chars = cleaned.reduce((total, item) => total + item.length, 0);
  if (chars > env.translation.maxChars) return null;
  if (!reserveChars(chars)) return null;

  let translated: string[];
  try {
    switch (env.translation.provider) {
      case 'fake':
        translated = await translateWithFake(cleaned, sourceLanguage, targetLanguage);
        break;
      case 'openai':
        translated = await translateWithOpenAI(cleaned, sourceLanguage, targetLanguage);
        break;
      case 'deepl':
        translated = await translateWithDeepL(cleaned, sourceLanguage, targetLanguage);
        break;
      case 'mymemory':
        translated = await translateWithMyMemory(cleaned, sourceLanguage, targetLanguage);
        break;
      default:
        releaseChars(chars);
        return null;
    }
  } catch (error) {
    // Un fallo del proveedor no consume cupo.
    releaseChars(chars);
    throw error;
  }

  if (translated.length !== cleaned.length || translated.some((item) => !item.trim())) {
    releaseChars(chars);
    throw new Error('La traducción llegó incompleta');
  }

  return translated.map((item) => item.trim());
}

/**
 * Traduce título, apertura y, si se proporcionan, todas las etapas del relato.
 * Devuelve null cuando no hay proveedor configurado o el idioma ya es destino.
 */
export async function translateStory({
  title,
  content,
  stages,
  sourceLanguage,
  targetLanguage = env.translation.targetLanguage,
}: TranslateInput): Promise<TranslatedStory | null> {
  const cleanStages = stages?.map((item) => item.trim());
  const extra = cleanStages?.slice(1).filter(Boolean) ?? [];
  const texts = [title, content, ...extra];
  const translated = await translateTexts({ texts, sourceLanguage, targetLanguage });
  if (!translated) return null;

  const result: TranslatedStory = {
    title: translated[0],
    content: translated[1],
  };
  if (cleanStages) {
    let extraIndex = 2;
    result.stages = cleanStages.map((stage, index) => {
      if (index === 0) return translated[1];
      if (!stage) return '';
      return translated[extraIndex++] ?? stage;
    });
  }
  return result;
}
