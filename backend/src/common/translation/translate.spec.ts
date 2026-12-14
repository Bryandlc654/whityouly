import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { env } from '../../config/env.js';
import {
  isTranslationEntryFresh,
  publicTranslations,
  resetTranslationBudgetForTests,
  translateStory,
  translateTexts,
  translationSourceHash,
} from './translate.js';

const original = { ...env.translation };

describe('traducción de relatos', () => {
  beforeEach(() => {
    Object.assign(env.translation, original, {
      provider: 'fake',
      targetLanguage: 'en',
      maxChars: 6000,
      dailyCharLimit: 100000,
      cacheTtlMs: 30 * 24 * 60 * 60_000,
    });
    resetTranslationBudgetForTests();
  });

  afterEach(() => {
    Object.assign(env.translation, original);
    resetTranslationBudgetForTests();
  });

  it('el proveedor fake traduce de forma determinista', async () => {
    const result = await translateStory({
      title: 'Título',
      content: 'Contenido público',
      sourceLanguage: 'es',
    });
    expect(result).toEqual({
      title: '[en] Título',
      content: '[en] Contenido público',
    });
  });

  it('traduce todas las etapas en una llamada y respeta el límite total', async () => {
    const result = await translateStory({
      title: 'Título',
      content: 'Apertura',
      stages: ['Apertura', 'Segunda etapa', ''],
      sourceLanguage: 'es',
    });
    expect(result).toEqual({
      title: '[en] Título',
      content: '[en] Apertura',
      stages: ['[en] Apertura', '[en] Segunda etapa', ''],
    });

    expect(
      await translateTexts({
        texts: ['Uno', 'Dos'],
        sourceLanguage: 'es',
      }),
    ).toEqual(['[en] Uno', '[en] Dos']);

    env.translation.maxChars = 5;
    expect(
      await translateStory({
        title: 'Título',
        content: 'Apertura',
        stages: ['Apertura', 'Otra etapa larga'],
        sourceLanguage: 'es',
      }),
    ).toBeNull();
  });

  it('no traduce si el idioma origen es el destino o el texto supera el límite', async () => {
    expect(
      await translateStory({
        title: 'Title',
        content: 'Content',
        sourceLanguage: 'en',
        targetLanguage: 'en',
      }),
    ).toBeNull();

    env.translation.maxChars = 10;
    expect(
      await translateStory({
        title: 'Título largo',
        content: 'Contenido largo',
        sourceLanguage: 'es',
      }),
    ).toBeNull();
  });

  it('respeta el cupo diario de caracteres', async () => {
    env.translation.dailyCharLimit = 10;
    expect(
      await translateStory({
        title: 'Título',
        content: 'Contenido',
        sourceLanguage: 'es',
      }),
    ).toBeNull();

    resetTranslationBudgetForTests();
    env.translation.dailyCharLimit = 100;
    const first = await translateStory({
      title: 'Título',
      content: 'Contenido',
      sourceLanguage: 'es',
    });
    expect(first).not.toBeNull();
  });

  it('la huella cambia si cambia el texto origen o el idioma', () => {
    const base = {
      title: 'Título',
      content: 'Contenido',
      sourceLanguage: 'es',
      targetLanguage: 'en',
    };
    const hash = translationSourceHash(base);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(translationSourceHash({ ...base, content: 'Otro contenido' })).not.toBe(hash);
    expect(translationSourceHash({ ...base, targetLanguage: 'pt' })).not.toBe(hash);
  });

  it('reutiliza una traducción solo si coincide la huella y no caducó', () => {
    const hash = translationSourceHash({
      title: 'Título',
      content: 'Contenido',
      sourceLanguage: 'es',
      targetLanguage: 'en',
    });
    const now = Date.parse('2026-12-14T12:00:00Z');
    const fresh = {
      title: 'Title',
      content: 'Content',
      sourceHash: hash,
      translatedAt: new Date(now - 1000).toISOString(),
    };
    expect(isTranslationEntryFresh(fresh, hash, now)).toBe(true);
    expect(isTranslationEntryFresh({ ...fresh, sourceHash: 'otra' }, hash, now)).toBe(false);
    expect(isTranslationEntryFresh({ title: 'Title', content: 'Content' }, hash, now)).toBe(false);

    env.translation.cacheTtlMs = 500;
    expect(isTranslationEntryFresh(fresh, hash, now)).toBe(false);
  });

  it('las respuestas públicas solo exponen título y contenido', () => {
    const clean = publicTranslations({
      en: {
        title: 'Title',
        content: 'Content',
        sourceHash: 'secreto-interno',
        translatedAt: '2026-12-14T12:00:00Z',
      },
      invalid: 'no-es-objeto',
    });
    expect(clean).toEqual({ en: { title: 'Title', content: 'Content' } });
    expect(publicTranslations(null)).toBeNull();
  });
});
