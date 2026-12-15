#!/usr/bin/env node
/**
 * Withyouly E2E smoke
 * -------------------
 * Pruebas de aceptación públicas y autenticadas opcionales contra una URL real.
 * Usa el Chrome instalado en el sistema a través de `playwright-core`: no
 * descarga navegadores ni instala binarios.
 *
 * Uso:
 *   npm run e2e
 *   E2E_BASE_URL=http://localhost:3000 npm run e2e
 *   E2E_EMAIL=... E2E_PASSWORD=... npm run e2e
 *
 * Salida: PASS/FAIL por prueba, SKIP cuando falta un dato externo.
 * Código de salida: 1 si alguna prueba falla; 0 si todo pasa o se omite.
 * Evidencia: solo las capturas de los fallos, en e2e/.artifacts/.
 *
 * Este script no escribe datos de contenido: no publica, no comenta, no guarda
 * relatos, no sigue cuentas y no cambia preferencias. Los tests autenticados
 * abren menús y modales y los cierran; el único estado creado es una sesión de
 * login que se revoca al final.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ARTIFACTS_DIR = path.join(__dirname, '.artifacts');

const BASE_URL = (process.env.E2E_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const STORY_ID = (process.env.E2E_STORY_ID || '').trim();
const EMAIL = (process.env.E2E_EMAIL || '').trim();
const PASSWORD = process.env.E2E_PASSWORD || '';
const HEADLESS = process.env.E2E_HEADLESS !== '0';
const NAV_TIMEOUT = toInt(process.env.E2E_NAV_TIMEOUT, 45000);
const ACTION_TIMEOUT = toInt(process.env.E2E_ACTION_TIMEOUT, 15000);

const VIEWPORTS = {
  small: { width: 360, height: 800 },
  mobile: { width: 390, height: 844 },
  desktop: { width: 1440, height: 900 },
};
const SPANISH_PRESENTATION = [
  'Tu santuario personal de empatía',
  'Crear mi personaje',
  'Ya tengo cuenta',
  'Identidad anónima',
  'Empezar ahora',
  'Tu voz merece un lugar sin rostro',
  'Ingresar',
];

const ENGLISH_PRESENTATION = [
  'Your personal sanctuary of empathy.',
  'Create my character',
  'I already have an account',
  'Start now',
];

const SPANISH_HELP = [
  'Withyouly acompaña',
  '¿Tú o alguien está en peligro inmediato?',
  'Reportar contenido',
  'Centro de seguridad',
  'Protege tu identidad',
  'Contactar soporte',
  'Normas de la comunidad',
];

const ENGLISH_HELP = [
  'Withyouly accompanies you',
  'Are you or someone else in immediate danger?',
  'Report content',
  'Community rules',
];

const SPANISH_COUNTRIES = [
  'Perú',
  'México',
  'España',
  'Alemania',
  'Estados Unidos',
  'Reino Unido',
  'Japón',
  'Corea del Sur',
  'Canadá',
  'Francia',
  'Italia',
];

const useColor = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
const paint = (code, text) => (useColor ? `\u001b[${code}m${text}\u001b[0m` : text);
const green = (text) => paint('32', text);
const red = (text) => paint('31', text);
const yellow = (text) => paint('33', text);
const dim = (text) => paint('2', text);

const results = { pass: 0, fail: 0, skip: 0, rows: [] };

class SkipTest extends Error {}
function toInt(value, fallback) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function assertEqual(actual, expected, label) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label}: esperado ${e}, obtenido ${a}`);
}

function assertIncludes(text, needle, label) {
  if (!text.includes(needle)) {
    throw new Error(`${label}: falta el texto esperado "${needle}"`);
  }
}

function assertNotIncludes(text, needle, label) {
  if (text.includes(needle)) {
    throw new Error(`${label}: aparece el texto que no debería estar "${needle}"`);
  }
}

function slug(value) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'test';
}
function recordPass(name, detail, warning, duration) {
  results.pass += 1;
  results.rows.push({ status: 'PASS', name, detail, warning, duration });
  console.log('  ' + green('\u2713 PASS') + '  ' + name + ' ' + dim('(' + duration + ' ms)') + (detail ? ' - ' + detail : ''));
  if (warning) console.log('          ' + yellow('aviso') + ': ' + warning);
}

function recordFail(name, message, shot, duration) {
  results.fail += 1;
  results.rows.push({ status: 'FAIL', name, detail: message, shot, duration });
  console.log('  ' + red('\u2717 FAIL') + '  ' + name + ' ' + dim('(' + duration + ' ms)'));
  console.log('          ' + red(message));
  if (shot) console.log('          captura: ' + shot);
}

function recordSkip(name, reason) {
  results.skip += 1;
  results.rows.push({ status: 'SKIP', name, detail: reason });
  console.log('  ' + yellow('- SKIP') + '  ' + name + ' - ' + reason);
}
function chromeCandidates() {
  const candidates = [];
  if (process.env.CHROME_PATH) candidates.push(process.env.CHROME_PATH);

  if (process.platform === 'win32') {
    if (process.env.LOCALAPPDATA) {
      candidates.push(path.join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe'));
    }
    candidates.push(
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    );
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
    );
  } else {
    candidates.push(
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/snap/bin/chromium',
    );
  }

  return candidates.filter((candidate) => {
    try {
      return Boolean(candidate) && fs.statSync(candidate).isFile();
    } catch {
      return false;
    }
  });
}
function monitorPage(page) {
  const state = { pageErrors: [], consoleErrors: [], serverErrors: [] };

  page.on('pageerror', (error) => {
    state.pageErrors.push(error.message);
  });

  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text().trim();
    if (!text) return;
    if (/^Failed to load resource/i.test(text)) return;
    if (/^net::ERR_ABORTED/i.test(text)) return;
    if (state.consoleErrors.length < 10) state.consoleErrors.push(text.slice(0, 300));
  });

  page.on('response', (response) => {
    const status = response.status();
    if (status < 500) return;
    const type = response.request().resourceType();
    if (!['document', 'xhr', 'fetch'].includes(type)) return;
    if (state.serverErrors.length < 10) {
      state.serverErrors.push(status + ' ' + response.url());
    }
  });

  return state;
}

function isFatalConsole(text) {
  return /hydration|hydrating|minified react error|maximum update depth|uncaught/i.test(text);
}

function checkMonitor(state) {
  if (state.pageErrors.length) {
    throw new Error('Error de pagina no capturado: ' + state.pageErrors.slice(0, 3).join(' | '));
  }
  if (state.serverErrors.length) {
    throw new Error('Respuesta 5xx: ' + state.serverErrors.slice(0, 3).join(' | '));
  }

  const fatal = state.consoleErrors.filter(isFatalConsole);
  if (fatal.length) {
    throw new Error('Error de consola critico: ' + fatal.slice(0, 2).join(' | '));
  }

  if (!state.consoleErrors.length) return '';
  const preview = state.consoleErrors.slice(0, 2).join(' | ');
  return state.consoleErrors.length + ' error(es) de consola no critica(s): ' + preview;
}
async function screenshot(page, name) {
  try {
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const file = path.join(ARTIFACTS_DIR, stamp + '_' + slug(name) + '.png');
    await page.screenshot({ path: file, fullPage: true });
    return path.relative(process.cwd(), file);
  } catch (error) {
    return '(no se pudo guardar la captura: ' + error.message + ')';
  }
}

async function goto(page, route) {
  const url = route.startsWith('http') ? route : BASE_URL + route;
  const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT });
  if (response && response.status() >= 400) {
    throw new Error('GET ' + route + ' devolvio HTTP ' + response.status());
  }
  return response;
}

async function isVisible(locator) {
  try {
    return await locator.isVisible();
  } catch {
    return false;
  }
}

async function visibleLanguageSelect(page) {
  const selects = page.locator('.lang-switch select');
  const count = await selects.count();
  for (let index = 0; index < count; index += 1) {
    const select = selects.nth(index);
    if (await select.isVisible()) return select;
  }
  throw new Error('No hay un selector de idioma visible (.lang-switch select)');
}

async function optionTexts(select) {
  return (await select.locator('option').allTextContents()).map((text) =>
    text.replace(/\s+/g, ' ').trim(),
  );
}
async function measureOverflow(page) {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const body = document.body;
    const offenders = [];

    for (const element of document.querySelectorAll('body *')) {
      const style = getComputedStyle(element);
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
        continue;
      }
      const rect = element.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) continue;
      if (rect.right > window.innerWidth + 1) {
        const className = typeof element.className === 'string' ? element.className : '';
        offenders.push({
          tag: element.tagName.toLowerCase(),
          className: className.slice(0, 80),
          right: Math.round(rect.right),
          width: Math.round(rect.width),
        });
        if (offenders.length >= 5) break;
      }
    }

    return {
      innerWidth: window.innerWidth,
      docScrollWidth: doc.scrollWidth,
      docClientWidth: doc.clientWidth,
      bodyScrollWidth: body ? body.scrollWidth : 0,
      offenders,
    };
  });
}

async function assertNoHorizontalOverflow(page, label) {
  await page.evaluate(() => (document.fonts ? document.fonts.ready : Promise.resolve()));
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );

  const metrics = await measureOverflow(page);
  if (metrics.docScrollWidth > metrics.docClientWidth + 1) {
    const offenders = metrics.offenders.length
      ? ' | elementos: ' + metrics.offenders
          .map((item) => item.tag + '.' + item.className + ' (right=' + item.right + ', width=' + item.width + ')')
          .join(' | ')
      : '';
    throw new Error(
      label + ': desbordamiento horizontal. innerWidth=' + metrics.innerWidth +
        ', documentElement.scrollWidth=' + metrics.docScrollWidth +
        ', clientWidth=' + metrics.docClientWidth +
        ', body.scrollWidth=' + metrics.bodyScrollWidth + offenders,
    );
  }
  return metrics;
}
async function forceEnglish(context) {
  await context.addCookies([{ name: 'withyouly-language', value: 'en', url: BASE_URL }]);
  await context.addInitScript(() => {
    try {
      window.localStorage.setItem('withyouly-language', 'en');
      // Evita que el tutorial de bienvenida tape el feed en cuentas nuevas.
      window.localStorage.setItem('withyouly-how-to-start-v58', 'seen');
    } catch {
      /* almacenamiento bloqueado */
    }
  });
}

async function waitForHome(page, label) {
  try {
    await page.locator('.home-screen').waitFor({ state: 'visible', timeout: 35000 });
  } catch {
    throw new Error(label + ': el feed no llego a cargar (.home-screen no visible en 35 s)');
  }
}

async function runTest(browser, test) {
  const started = Date.now();
  let context;
  let page;

  try {
    context = await browser.newContext({
      viewport: test.viewport,
      locale: 'es-ES',
    });
    if (test.english) await forceEnglish(context);

    page = await context.newPage();
    page.setDefaultTimeout(ACTION_TIMEOUT);
    page.setDefaultNavigationTimeout(NAV_TIMEOUT);
    const monitor = monitorPage(page);

    const detail = await test.run(page);
    const warning = checkMonitor(monitor);
    recordPass(test.name, detail || '', warning, Date.now() - started);
  } catch (error) {
    if (error instanceof SkipTest) {
      recordSkip(test.name, error.message);
    } else {
      const shot = page ? await screenshot(page, test.name) : null;
      recordFail(test.name, error.message, shot, Date.now() - started);
    }
  } finally {
    if (context) await context.close().catch(() => {});
  }
}

async function runTestInContext(context, test) {
  const started = Date.now();
  let page;

  try {
    page = await context.newPage();
    page.setDefaultTimeout(ACTION_TIMEOUT);
    page.setDefaultNavigationTimeout(NAV_TIMEOUT);
    if (test.viewport) await page.setViewportSize(test.viewport);
    const monitor = monitorPage(page);

    const detail = await test.run(page);
    const warning = checkMonitor(monitor);
    recordPass(test.name, detail || '', warning, Date.now() - started);
  } catch (error) {
    if (error instanceof SkipTest) {
      recordSkip(test.name, error.message);
    } else {
      const shot = page ? await screenshot(page, test.name) : null;
      recordFail(test.name, error.message, shot, Date.now() - started);
    }
  } finally {
    if (page) await page.close().catch(() => {});
  }
}
async function mockTranslatedPublicStory(page) {
  const now = '2026-12-14T12:00:00.000Z';
  const json = (route, body, status = 200) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

  await page.route(/\/auth\/refresh(\?|$)/, (route) =>
    json(route, { message: 'Sin sesión' }, 401),
  );
  await page.route(/\/stories\/story-i18n(\?|$)/, (route) =>
    json(route, {
      id: 'story-i18n',
      title: 'Título original en español',
      language: 'es',
      translations: {
        en: {
          title: 'Translated English title',
          content: 'Translated English body for the reader.',
          stages: [
            'Translated English body for the reader.',
            'Translated English second stage.',
          ],
        },
      },
      status: 'PUBLISHED',
      visibility: 'PUBLIC',
      guestReadable: true,
      author: { name: 'AutoraPrueba', avatarUrl: null },
      categories: ['Ansiedad'],
      emotions: [],
      tags: [],
      updates: [
        {
          id: 'u1',
          stageOrder: 1,
          content: 'Cuerpo original en español.',
          createdAt: now,
        },
        {
          id: 'u2',
          stageOrder: 2,
          content: 'Segunda etapa original en español.',
          createdAt: now,
        },
      ],
      supportCount: 0,
      commentCount: 0,
      commentsPaused: false,
      createdAt: now,
      updatedAt: now,
    }),
  );
}

async function mockPreferencesAccount(page) {
  const json = (route, body, status = 200) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  await page.route(/\/auth\/refresh(\?|$)/, (route) =>
    json(route, { accessToken: 'e2e-palette-token' }),
  );
  await page.route(/\/users\/me(\?|$)/, (route) => json(route, {}));
  await page.route(/\/characters\/me(\?|$)/, (route) =>
    json(route, { name: 'Tester', avatarUrl: null }),
  );
}

async function mockCommentStory(page, options = {}) {
  const now = '2026-12-14T12:00:00.000Z';
  const translations = options.translations ?? null;
  let created = null;
  const json = (route, body, status = 200) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

  await page.route(/\/auth\/refresh(\?|$)/, (route) =>
    json(route, { accessToken: 'e2e-comments-token' }),
  );
  await page.route(/\/characters\/me(\?|$)/, (route) =>
    json(route, {
      id: 'char-comments',
      name: 'Tester',
      avatarUrl: null,
      tagline: null,
      interests: [],
      stories: 0,
      followers: 0,
    }),
  );
  await page.route(/\/users\/me(\?|$)/, (route) => json(route, {}));
  await page.route(/\/characters\/me\/following(\?|$)/, (route) => json(route, { items: [] }));
  await page.route(/\/follows(\?|$)/, (route) => json(route, { characters: [], stories: [] }));
  await page.route(/\/supporting-stories(\?|$)/, (route) => json(route, { storyIds: [] }));
  await page.route(/\/bookmarks(\?|$)/, (route) => json(route, { items: [] }));
  await page.route(/\/discover\/featured(\?|$)/, (route) => json(route, { items: [] }));
  await page.route(/\/stories\/view\/story-1(\?|$)/, (route) =>
    json(route, {
      id: 'story-1',
      title: 'Relato de prueba',
      status: 'PUBLISHED',
      language: 'es',
      translations,
      author: { name: 'AutoraPrueba', avatarUrl: null },
      categories: ['Ansiedad'],
      emotions: [],
      tags: [],
      updates: [
        {
          id: 'u1',
          stageOrder: 1,
          content: 'Contenido de prueba para el lector.',
          createdAt: now,
        },
        {
          id: 'u2',
          stageOrder: 2,
          content: 'Segunda etapa de prueba.',
          createdAt: now,
        },
      ],
      supportCount: 0,
      commentCount: 0,
      commentsPaused: false,
      guestReadable: true,
      createdAt: now,
      updatedAt: now,
    }),
  );
  await page.route(/\/comments\/story\/story-1\/draft(\?|$)/, (route) =>
    json(route, { content: '', updatedAt: null }),
  );
  await page.route(/\/comments\/story\/story-1(\?|$)/, (route) => {
    if (route.request().method() === 'POST') {
      const payload = route.request().postDataJSON();
      created = payload;
      return json(route, {
        id: 'comment-1',
        content: payload.content,
        parentId: null,
        author: { name: 'Tester', avatarUrl: null },
        isOwn: true,
        helpfulCount: 0,
        helpfulByMe: false,
        createdAt: now,
        updatedAt: now,
      });
    }
    return json(route, { items: [], commentCount: 0, nextCursor: null });
  });
  await page.route(/\/stories(\?|$)/, (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.has('q')) {
      return json(route, {
        items: [
          {
            id: 'story-1',
            title: 'Relato de prueba',
            language: 'es',
            translations,
            author: { name: 'AutoraPrueba', avatarUrl: null },
            categories: ['Ansiedad'],
            emotions: [],
            tags: [],
            opening: {
              id: 'u1',
              stageOrder: 1,
              content: 'Contenido de prueba para el lector.',
              createdAt: now,
            },
            stageCount: 1,
            supportCount: 0,
            commentCount: 1,
            createdAt: now,
            updatedAt: now,
          },
        ],
        nextCursor: null,
      });
    }
    return json(route, { items: [], nextCursor: null });
  });

  return { getCreated: () => created };
}

async function openMockedStoryComments(page) {
  await goto(page, '/explorar');
  const search = page.locator('.search-input input[type="search"]');
  await search.waitFor({ state: 'visible' });
  await search.fill('prueba');
  await search.press('Enter');
  const post = page.locator('.post').first();
  await post.waitFor({ state: 'visible', timeout: 15000 });
  await post.locator('.post-actions button').nth(1).click();
  const textarea = page.locator('.story-viewer .comment-composer textarea');
  await textarea.waitFor({ state: 'visible', timeout: 15000 });
  await page.waitForFunction(
    () => {
      const element = document.querySelector('.story-viewer .comment-composer textarea');
      return Boolean(element) && !element.disabled;
    },
    undefined,
    { timeout: 10000 },
  );
  return textarea;
}

const publicTests = [
  {
    name: 'login: carga y selector con exactamente Español e English',
    viewport: VIEWPORTS.desktop,
    async run(page) {
      await goto(page, '/login');
      await page.locator('#identifier').waitFor({ state: 'visible' });

      const select = await visibleLanguageSelect(page);
      const options = await optionTexts(select);
      assertEqual(options, ['Español', 'English'], 'Opciones del selector de idioma');

      assert(await page.locator('#password').isVisible(), 'El campo de contrasena no esta visible');
      return 'opciones=' + JSON.stringify(options);
    },
  },
  {
    name: 'tema: botón visible, cambio a claro/oscuro y persistencia SSR',
    viewport: VIEWPORTS.desktop,
    async run(page) {
      const themeState = () =>
        page.evaluate(() => {
          const root = document.documentElement;
          const toggle = document.querySelector('.theme-toggle');
          return {
            attr: root.dataset.theme ?? null,
            storage: window.localStorage.getItem('withyouly-theme'),
            cookie: document.cookie,
            label: toggle?.getAttribute('aria-label') ?? '',
            text: (toggle?.textContent ?? '').replace(/\s+/g, ' ').trim(),
            visible: Boolean(toggle) && toggle.getBoundingClientRect().width > 0,
          };
        });

      await goto(page, '/login');
      await page.locator('#identifier').waitFor({ state: 'visible' });
      const initial = await themeState();
      assert(initial.visible, 'El botón de tema no está visible en /login');
      assertIncludes(initial.label, 'Cambiar a modo oscuro', 'Etiqueta inicial del botón de tema');
      assertIncludes(initial.text, 'Modo oscuro', 'Texto inicial del botón de tema');

      const clickToggleTo = async (expected) => {
        for (let attempt = 0; attempt < 8; attempt += 1) {
          await page.locator('.theme-toggle').click();
          try {
            await page.waitForFunction(
              (value) => {
                const toggle = document.querySelector('.theme-toggle');
                const next = value === 'light' ? 'dark' : 'light';
                return (
                  document.documentElement.dataset.theme === value &&
                  toggle?.getAttribute('data-theme-current') === value &&
                  toggle?.getAttribute('data-theme-next') === next
                );
              },
              expected,
              { timeout: 1500 },
            );
            return;
          } catch {
            /* aún hidratando: reintenta el clic */
          }
        }
        throw new Error(`El botón de tema no cambió data-theme a ${expected}`);
      };

      await clickToggleTo('dark');
      const dark = await themeState();
      assertEqual(dark.attr, 'dark', 'data-theme tras cambiar a oscuro');
      assertEqual(dark.storage, 'dark', 'localStorage tras cambiar a oscuro');
      assertIncludes(dark.cookie, 'withyouly-theme=dark', 'Cookie tras cambiar a oscuro');
      assertIncludes(dark.label, 'Cambiar a modo claro', 'Etiqueta para volver a claro');
      assertIncludes(dark.text, 'Modo claro', 'Texto para volver a claro');

      const token = await page.context().cookies();
      const serverDark = await page.context().request.get(BASE_URL + '/login', {
        headers: { Cookie: token.map((item) => `${item.name}=${item.value}`).join('; ') },
      });
      assertIncludes(await serverDark.text(), 'data-theme="dark"', 'HTML SSR con tema oscuro');

      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('#identifier').waitFor({ state: 'visible' });
      assertEqual((await themeState()).attr, 'dark', 'Tema oscuro persiste tras recargar');

      await goto(page, '/presentacion');
      await page.locator('.theme-toggle').waitFor({ state: 'visible' });
      await clickToggleTo('light');
      const light = await themeState();
      assertEqual(light.attr, 'light', 'data-theme tras cambiar a claro');
      assertEqual(light.storage, 'light', 'localStorage tras cambiar a claro');
      assertIncludes(light.cookie, 'withyouly-theme=light', 'Cookie tras cambiar a claro');
      assertIncludes(light.label, 'Cambiar a modo oscuro', 'Etiqueta tras volver a claro');
      assertIncludes(light.text, 'Modo oscuro', 'Texto tras volver a claro');

      // Modo sistema oscuro sin cookie: el botón debe ofrecer pasar a claro, no a oscuro.
      await page.context().clearCookies();
      await page.evaluate(() => window.localStorage.removeItem('withyouly-theme'));
      await page.emulateMedia({ colorScheme: 'dark' });
      await goto(page, '/presentacion');
      await page.locator('.theme-toggle').waitFor({ state: 'visible' });
      const systemDark = await themeState();
      assertEqual(systemDark.attr, null, 'Sin data-theme en modo sistema');
      assertIncludes(systemDark.label, 'Cambiar a modo claro', 'Acción correcta en sistema oscuro');
      await clickToggleTo('light');
      assertEqual((await themeState()).attr, 'light', 'Pasa a claro desde sistema oscuro');
      return 'botón visible en login/presentación, claro/oscuro y persistencia SSR verificados';
    },
  },
  {
    name: 'login 360px: selector visible y sin desbordamiento horizontal',
    viewport: VIEWPORTS.small,
    async run(page) {
      await goto(page, '/login');
      await page.locator('#identifier').waitFor({ state: 'visible' });

      const select = await visibleLanguageSelect(page);
      assert(await select.isVisible(), 'El selector de idioma no esta visible a 360 px');

      const metrics = await assertNoHorizontalOverflow(page, 'login a 360 px');
      return 'innerWidth=' + metrics.innerWidth + ', scrollWidth=' + metrics.docScrollWidth;
    },
  },
  {
    name: 'idioma: English actualiza html lang y persiste al recargar',
    viewport: VIEWPORTS.desktop,
    async run(page) {
      await goto(page, '/login');
      await page.locator('#identifier').waitFor({ state: 'visible' });

      const select = await visibleLanguageSelect(page);
      await select.selectOption('en');
      await page.waitForFunction(
        () => document.documentElement.lang === 'en',
        undefined,
        { timeout: 5000 },
      );

      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('#identifier').waitFor({ state: 'visible' });
      await page.waitForFunction(
        () => document.documentElement.lang === 'en',
        undefined,
        { timeout: 5000 },
      );

      const value = await (await visibleLanguageSelect(page)).inputValue();
      assertEqual(value, 'en', 'Valor del selector tras recargar');
      assertEqual(
        await page.evaluate(() => document.documentElement.lang),
        'en',
        'html lang tras recargar',
      );

      const stored = await page.evaluate(() => {
        try {
          return window.localStorage.getItem('withyouly-language');
        } catch {
          return null;
        }
      });
      assertEqual(stored, 'en', 'Idioma en localStorage');
      return 'html lang=en, localStorage=en tras recargar';
    },
  },
  {
    name: 'presentacion EN: sin textos clave en español',
    viewport: VIEWPORTS.desktop,
    english: true,
    async run(page) {
      await goto(page, '/presentacion');
      await page.locator('h1').first().waitFor({ state: 'visible' });
      await page.waitForFunction(
        () => document.documentElement.lang === 'en',
        undefined,
        { timeout: 8000 },
      );

      const text = await page.locator('body').innerText();
      for (const needle of ENGLISH_PRESENTATION) assertIncludes(text, needle, 'Presentacion EN');
      for (const needle of SPANISH_PRESENTATION) assertNotIncludes(text, needle, 'Presentacion EN');

      await assertNoHorizontalOverflow(page, 'presentacion a 1440 px');
      return ENGLISH_PRESENTATION.length + ' textos EN presentes, 0 textos ES';
    },
  },
  {
    name: 'ayuda EN: sin textos clave en español',
    viewport: VIEWPORTS.desktop,
    english: true,
    async run(page) {
      await goto(page, '/ayuda');
      await page.locator('h1').first().waitFor({ state: 'visible' });
      await page.waitForFunction(
        () => document.documentElement.lang === 'en',
        undefined,
        { timeout: 8000 },
      );

      const heading = (await page.locator('h1').first().innerText()).trim();
      assertEqual(heading, 'Help and safety', 'Titulo de /ayuda en ingles');

      const text = await page.locator('body').innerText();
      for (const needle of ENGLISH_HELP) assertIncludes(text, needle, 'Ayuda EN');
      for (const needle of SPANISH_HELP) assertNotIncludes(text, needle, 'Ayuda EN');

      return 'titulo, subtitulo y tarjetas en ingles';
    },
  },
  {
    name: 'avatares: SVG del catalogo con cache inmutable',
    viewport: VIEWPORTS.desktop,
    async run(page) {
      const response = await page.request.get(BASE_URL + '/avatars/25.svg');
      assertEqual(response.status(), 200, 'HTTP del avatar del catalogo');
      const cacheControl = (await response.headers())['cache-control'] ?? '';
      assertIncludes(cacheControl, 'immutable', 'Cache-Control del avatar del catalogo');
      assertIncludes(cacheControl, 'max-age=31536000', 'Duracion de cache del avatar');
      return 'cache-control=' + cacheControl;
    },
  },
  {
    name: 'explorar: avatar con 404/429 muestra iniciales de respaldo',
    viewport: VIEWPORTS.desktop,
    async run(page) {
      await page.route(/\/characters\/search(\?|$)/, (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            items: [
              {
                name: 'AuroraRespaldo',
                tagline: null,
                avatarUrl: '/avatars/25.svg',
                interests: [],
                stories: 0,
                followers: 0,
              },
              {
                name: 'BrisaRespaldo',
                tagline: null,
                avatarUrl: '/avatars/26.svg',
                interests: [],
                stories: 0,
                followers: 0,
              },
            ],
          }),
        }),
      );
      await page.route(/\/stories(?:\/featured)?(\?|$)/, (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ items: [], nextCursor: null }),
        }),
      );
      await page.route(/\/avatars\/25\.svg(\?|$)/, (route) =>
        route.fulfill({ status: 404, contentType: 'image/svg+xml', body: '' }),
      );
      await page.route(/\/avatars\/26\.svg(\?|$)/, (route) =>
        route.fulfill({
          status: 429,
          contentType: 'text/plain',
          headers: { 'Retry-After': '1' },
          body: 'limite',
        }),
      );

      await goto(page, '/explorar');
      const search = page.locator('.search-input input[type="search"]');
      await search.waitFor({ state: 'visible' });
      await search.fill('Respaldo');
      await search.press('Enter');

      await page.locator('.explore-person').first().waitFor({ state: 'visible', timeout: 15000 });
      await page.waitForFunction(
        () => {
          const avatars = Array.from(document.querySelectorAll('.explore-person-avatar .avatar'));
          return (
            avatars.length >= 2 &&
            avatars.every(
              (avatar) =>
                avatar.getAttribute('data-avatar-state') === 'fallback' &&
                (avatar.textContent ?? '').trim().length > 0 &&
                !avatar.querySelector('img'),
            )
          );
        },
        undefined,
        { timeout: 10000 },
      );

      const fallbacks = await page.locator('.explore-person-avatar .avatar').evaluateAll((nodes) =>
        nodes.map((node) => ({
          state: node.getAttribute('data-avatar-state'),
          initials: (node.textContent ?? '').trim(),
          images: node.querySelectorAll('img').length,
        })),
      );
      assert(
        fallbacks.some((item) => item.initials.startsWith('A')),
        'Falta el respaldo de iniciales para el 404',
      );
      assert(
        fallbacks.some((item) => item.initials.startsWith('B')),
        'Falta el respaldo de iniciales para el 429',
      );
      return JSON.stringify(fallbacks);
    },
  },
  {
    name: 'onboarding: avatares traducidos, con 429 reintentado y respaldo',
    viewport: VIEWPORTS.desktop,
    async run(page) {
      const stats = {
        requests: 0,
        active: 0,
        maxActive: 0,
        retried: 0,
        fallback404: 0,
      };
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#6246F5"/></svg>';

      await page.route(/\/auth\/refresh(\?|$)/, (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ accessToken: 'e2e-avatar-token' }),
        }),
      );
      await page.route(/\/characters\/me(\?|$)/, (route) =>
        route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'not found' }),
        }),
      );
      await page.route(/\/interests(\?|$)/, (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
      );
      await page.route(/\/avatars\/[^/]+\.svg(\?|$)/, async (route) => {
        const file = new URL(route.request().url()).pathname.split('/').pop();
        stats.requests += 1;
        stats.active += 1;
        stats.maxActive = Math.max(stats.maxActive, stats.active);
        await new Promise((resolve) => setTimeout(resolve, 25));
        try {
          if (file === '25.svg' && stats.retried === 0) {
            stats.retried += 1;
            await route.fulfill({
              status: 429,
              contentType: 'image/svg+xml',
              headers: { 'Retry-After': '1' },
              body: '',
            });
            return;
          }
          if (file === '26.svg') {
            stats.fallback404 += 1;
            await route.fulfill({ status: 404, contentType: 'image/svg+xml', body: '' });
            return;
          }
          await route.fulfill({
            status: 200,
            contentType: 'image/svg+xml',
            body: svg,
          });
        } finally {
          stats.active -= 1;
        }
      });

      await goto(page, '/onboarding');
      const gallery = page.locator('.avatar-gallery').first();
      await gallery.waitFor({ state: 'visible', timeout: 15000 });

      const buttons = gallery.locator('.alias-avatar');
      const totalPeople = await buttons.count();
      assertEqual(totalPeople, 12, 'Cantidad de avatares de personas');
      const animalsGallery = page.locator('.avatar-gallery').nth(1);
      const totalAnimals = await animalsGallery.locator('.alias-avatar').count();
      assertEqual(totalAnimals, 12, 'Cantidad de avatares de animales');

      const auroraButton = gallery.locator('.alias-avatar', { hasText: 'Aurora' });
      await auroraButton.scrollIntoViewIfNeeded();
      await auroraButton.locator('[data-catalog-avatar="loaded"]').waitFor({
        state: 'visible',
        timeout: 12000,
      });
      const oceanButton = gallery.locator('.alias-avatar', { hasText: 'Océano' });
      await oceanButton.scrollIntoViewIfNeeded();
      await oceanButton.locator('[data-catalog-avatar="failed"]').waitFor({
        state: 'visible',
        timeout: 12000,
      });
      const oceanFallback = (await oceanButton.locator('.avatar-fallback-letter').innerText()).trim();
      assertEqual(oceanFallback, 'O', 'Inicial de respaldo de Océano');
      assert(stats.retried >= 1, 'No se simulo el 429 inicial del avatar');
      assert(stats.maxActive <= 3, 'Concurrencia de miniaturas excesiva: ' + stats.maxActive);

      const labelsEs = await page.locator('.avatar-gallery .alias-avatar small').allTextContents();
      assertIncludes(labelsEs.join(' | '), 'Búho', 'Etiqueta ES de animales');
      assertIncludes(labelsEs.join(' | '), 'Semilla', 'Etiqueta ES de personas');

      const select = await visibleLanguageSelect(page);
      await select.selectOption('en');
      await page.waitForFunction(
        () => document.documentElement.lang === 'en',
        undefined,
        { timeout: 8000 },
      );
      const labelsEn = await page.locator('.avatar-gallery .alias-avatar small').allTextContents();
      assertIncludes(labelsEn.join(' | '), 'Ocean', 'Etiqueta EN de personas');
      assertIncludes(labelsEn.join(' | '), 'Owl', 'Etiqueta EN de animales');
      assertNotIncludes(labelsEn.join(' | '), 'Océano', 'Etiqueta EN sin restos en espanol');

      return (
        '24 avatares, peticiones=' +
        stats.requests +
        ', maxConcurrent=' +
        stats.maxActive +
        ', retry429=' +
        stats.retried +
        ', fallback404=' +
        stats.fallback404
      );
    },
  },
  {
    name: 'comentarios: el campo crece hasta 6 lineas, hace scroll y se reinicia al publicar',
    viewport: VIEWPORTS.desktop,
    async run(page) {
      const mock = await mockCommentStory(page);
      const textarea = await openMockedStoryComments(page);
      const measure = () =>
        textarea.evaluate((element) => ({
          height: element.getBoundingClientRect().height,
          overflowY: window.getComputedStyle(element).overflowY,
          scrollHeight: element.scrollHeight,
          clientHeight: element.clientHeight,
        }));

      const base = await measure();
      await textarea.fill('Una sola línea');
      await page.waitForTimeout(80);
      const one = await measure();
      assert(
        Math.abs(one.height - base.height) <= 2,
        `La altura de una línea cambió: base=${base.height}, una=${one.height}`,
      );

      await textarea.fill('Línea uno\nLínea dos\nLínea tres');
      await page.waitForTimeout(80);
      const three = await measure();
      assert(
        three.height > one.height + 12,
        `No creció a tres líneas: una=${one.height}, tres=${three.height}`,
      );

      const sixLines = Array.from({ length: 6 }, (_, index) => `Línea ${index + 1}`).join('\n');
      await textarea.fill(sixLines);
      await page.waitForTimeout(80);
      const six = await measure();
      assert(six.height > three.height + 12, `No creció a seis líneas: tres=${three.height}, seis=${six.height}`);
      assert(
        six.scrollHeight <= six.clientHeight + 2,
        `A seis líneas no debería haber scroll interno: scroll=${six.scrollHeight}, client=${six.clientHeight}`,
      );

      const tenLines = Array.from({ length: 10 }, (_, index) => `Línea ${index + 1}`).join('\n');
      await textarea.fill(tenLines);
      await page.waitForTimeout(80);
      const ten = await measure();
      assert(Math.abs(ten.height - six.height) <= 2, `La altura no se limitó a seis líneas: ${ten.height} vs ${six.height}`);
      assert(
        ten.overflowY === 'auto' && ten.scrollHeight > ten.clientHeight + 2,
        `A diez líneas falta scroll interno: overflow=${ten.overflowY}, scroll=${ten.scrollHeight}, client=${ten.clientHeight}`,
      );

      await textarea.fill(sixLines);
      await page.locator('.story-viewer .comment-composer button.primary').click();
      await page.waitForFunction(
        () => {
          const element = document.querySelector('.story-viewer .comment-composer textarea');
          return Boolean(element) && element.value === '';
        },
        undefined,
        { timeout: 10000 },
      );
      await page.waitForTimeout(120);
      const reset = await measure();
      assert(
        Math.abs(reset.height - base.height) <= 2,
        `La altura no se reinició tras publicar: base=${base.height}, tras envío=${reset.height}`,
      );
      const created = mock.getCreated();
      assert(created && String(created.content).includes('Línea 6'), 'No se envió el texto completo');

      return `alturas: base=${Math.round(base.height)}, 1=${Math.round(one.height)}, 3=${Math.round(three.height)}, 6=${Math.round(six.height)}, 10=${Math.round(ten.height)}, reset=${Math.round(reset.height)}`;
    },
  },
  {
    name: 'comentarios movil: el campo y Publicar quedan visibles al reducirse el area visible',
    viewport: VIEWPORTS.mobile,
    async run(page) {
      await mockCommentStory(page);
      const textarea = await openMockedStoryComments(page);
      await textarea.scrollIntoViewIfNeeded();
      await textarea.focus();

      // Simula el teclado virtual reduciendo el área visible de 844 a 520 px.
      await page.setViewportSize({ width: 390, height: 520 });
      await page.waitForTimeout(450);

      const sixLines = Array.from({ length: 6 }, (_, index) => `Línea ${index + 1}`).join('\n');
      await textarea.fill(sixLines);
      await page.waitForTimeout(450);

      const metrics = await page.evaluate(() => {
        const composer = document.querySelector('.story-viewer .comment-composer');
        const button = composer?.querySelector('button.primary');
        const layer = document.querySelector('.modal-layer');
        const rect = (element) => {
          if (!element) return null;
          const box = element.getBoundingClientRect();
          return { top: box.top, bottom: box.bottom, height: box.height };
        };
        return {
          innerHeight: window.innerHeight,
          visualHeight: Number.parseFloat(
            getComputedStyle(document.documentElement).getPropertyValue('--visual-height'),
          ),
          layer: rect(layer),
          composer: rect(composer),
          button: rect(button),
        };
      });

      assert(metrics.composer && metrics.button, 'No se encontró el compositor o el botón Publicar');
      assert(
        Math.abs(metrics.visualHeight - metrics.innerHeight) <= 2,
        `--visual-height no siguió al área visible: ${metrics.visualHeight} vs ${metrics.innerHeight}`,
      );
      assert(
        metrics.button.bottom <= metrics.innerHeight + 1,
        `El botón Publicar queda tapado: bottom=${metrics.button.bottom}, visible=${metrics.innerHeight}`,
      );
      assert(
        metrics.button.top >= 0 && metrics.composer.top >= 0,
        `El compositor sale por arriba: top=${metrics.composer.top}`,
      );
      assert(
        metrics.layer && metrics.layer.height <= metrics.innerHeight + 1,
        `La capa modal supera el área visible: ${metrics.layer?.height} vs ${metrics.innerHeight}`,
      );

      return `visible=${Math.round(metrics.innerHeight)}, composerBottom=${Math.round(metrics.composer.bottom)}, buttonBottom=${Math.round(metrics.button.bottom)}`;
    },
  },
  {
    name: 'traduccion: el lector modal alterna original y traduccion sin recargar',
    viewport: VIEWPORTS.desktop,
    english: true,
    async run(page) {
      await mockCommentStory(page, {
        translations: {
          en: {
            title: 'Translated modal title',
            content: 'Translated modal body.',
            stages: ['Translated modal body.', 'Translated second stage.'],
          },
        },
      });
      await openMockedStoryComments(page);
      await page.waitForFunction(
        () => document.documentElement.lang === 'en',
        undefined,
        { timeout: 8000 },
      );
      const heading = page.locator('.story-viewer .modal-head h2');
      const body = page.locator('.story-viewer .story-stage-text').nth(0);
      const secondBody = page.locator('.story-viewer .story-stage-text').nth(1);
      assertEqual((await heading.innerText()).trim(), 'Translated modal title', 'Título traducido modal');
      assertEqual((await body.innerText()).trim(), 'Translated modal body.', 'Cuerpo traducido modal');
      assertEqual(
        (await secondBody.innerText()).trim(),
        'Translated second stage.',
        'Segunda etapa traducida modal',
      );

      const toggle = page.locator('.story-viewer .story-viewer-translation .translation-toggle');
      await toggle.click();
      assertEqual(
        (await heading.innerText()).trim(),
        'Relato de prueba',
        'Título original en modal',
      );
      assertEqual(
        (await body.innerText()).trim(),
        'Contenido de prueba para el lector.',
        'Cuerpo original en modal',
      );
      assertEqual(
        (await secondBody.innerText()).trim(),
        'Segunda etapa de prueba.',
        'Segunda etapa original modal',
      );
      await toggle.click();
      assertEqual((await heading.innerText()).trim(), 'Translated modal title', 'Vuelta a traducción modal');
      return 'toggle modal traducido/original correcto en todas las etapas';
    },
  },
  {
    name: 'traduccion: relato ES en EN muestra traduccion y vuelve al original; en ES no hay boton',
    viewport: VIEWPORTS.desktop,
    english: true,
    async run(page) {
      await mockTranslatedPublicStory(page);
      await goto(page, '/relato/story-i18n');
      await page.waitForFunction(
        () => document.documentElement.lang === 'en',
        undefined,
        { timeout: 8000 },
      );

      const card = page.locator('.story-page-card');
      await card.waitFor({ state: 'visible', timeout: 15000 });
      await card.locator('h1').waitFor({ state: 'visible' });
      const translatedHeading = (await card.locator('h1').innerText()).trim();
      assertEqual(translatedHeading, 'Translated English title', 'Título traducido en EN');
      await page.locator('.story-stage-text').first().waitFor({ state: 'visible' });
      const translatedBody = (await page.locator('.story-stage-text').first().innerText()).trim();
      assertEqual(
        translatedBody,
        'Translated English body for the reader.',
        'Cuerpo traducido en EN',
      );
      const translatedSecond = (await page.locator('.story-stage-text').nth(1).innerText()).trim();
      assertEqual(
        translatedSecond,
        'Translated English second stage.',
        'Segunda etapa traducida en EN',
      );

      const toggle = card.locator('.translation-toggle');
      await toggle.waitFor({ state: 'visible' });
      assertEqual((await toggle.innerText()).trim(), 'View original', 'Botón para ver original');
      await toggle.click();
      await page.waitForFunction(
        () =>
          document.querySelector('.story-page-card h1')?.textContent?.trim() ===
          'Título original en español',
        undefined,
        { timeout: 8000 },
      );
      const originalBody = (await page.locator('.story-stage-text').first().innerText()).trim();
      assertEqual(originalBody, 'Cuerpo original en español.', 'Cuerpo original');
      const originalSecond = (await page.locator('.story-stage-text').nth(1).innerText()).trim();
      assertEqual(
        originalSecond,
        'Segunda etapa original en español.',
        'Segunda etapa original',
      );
      assertIncludes(
        (await card.locator('.translation-toggle').innerText()).trim(),
        'View translation',
        'Botón para volver a la traducción',
      );

      await card.locator('.translation-toggle').click();
      await page.waitForFunction(
        () =>
          document.querySelector('.story-page-card h1')?.textContent?.trim() ===
          'Translated English title',
        undefined,
        { timeout: 8000 },
      );

      const select = await visibleLanguageSelect(page);
      await select.selectOption('es');
      await page.waitForFunction(
        () => document.documentElement.lang === 'es',
        undefined,
        { timeout: 8000 },
      );
      await page.waitForFunction(
        () =>
          document.querySelector('.story-page-card h1')?.textContent?.trim() ===
          'Título original en español',
        undefined,
        { timeout: 8000 },
      );
      assertEqual(
        await card.locator('.translation-toggle').count(),
        0,
        'Sin botón de traducción en español',
      );
      return 'traducción EN, original, vuelta a traducción y sin botón en ES';
    },
  },
  {
    name: 'paletas: selección, tokens claro/oscuro y persistencia SSR sin recarga',
    viewport: VIEWPORTS.desktop,
    async run(page) {
      await mockPreferencesAccount(page);
      await goto(page, '/cuenta/preferencias');
      const group = page.locator('.palette-grid');
      await group.waitFor({ state: 'visible', timeout: 15000 });

      const paletteState = () =>
        page.evaluate(() => {
          const root = document.documentElement;
          const wy = document.querySelector('.wy') ?? root;
          const styles = getComputedStyle(wy);
          return {
            attr: root.dataset.palette,
            theme: root.dataset.theme ?? null,
            purple: styles.getPropertyValue('--purple').trim().toLowerCase(),
            primaryA: styles.getPropertyValue('--primary-a').trim().toLowerCase(),
            brandRgb: styles.getPropertyValue('--brand-rgb').trim().replace(/\s+/g, ''),
            storage: window.localStorage.getItem('withyouly-palette'),
            cookie: document.cookie,
          };
        });

      const initial = await paletteState();
      assertEqual(initial.attr, 'violet', 'Paleta inicial por defecto');
      assertEqual(await group.locator('.palette-option').count(), 4, 'Cantidad de paletas');

      const cases = [
        { label: 'Océano', value: 'ocean', light: '#006d8f', dark: '#5fc3de', rgb: '95,195,222' },
        { label: 'Bosque', value: 'forest', light: '#246c52', dark: '#6ed8ae', rgb: '110,216,174' },
        { label: 'Rosa', value: 'rose', light: '#a42c65', dark: '#f18cbc', rgb: '241,140,188' },
      ];

      for (const item of cases) {
        await group.locator('.palette-option', { hasText: item.label }).click();
        const light = await paletteState();
        assertEqual(light.attr, item.value, `data-palette tras pulsar ${item.label}`);
        assertEqual(light.storage, item.value, `localStorage de ${item.label}`);
        assertIncludes(light.cookie, `withyouly-palette=${item.value}`, `cookie de ${item.label}`);
        assertEqual(light.purple, item.light, `--purple claro de ${item.label}`);
        assertEqual(light.primaryA, item.light, `--primary-a claro de ${item.label}`);
      }

      // Modo oscuro + paleta Rosa: la especificidad del tema oscuro no pisa la paleta.
      await page.locator('.segmented button', { hasText: 'Oscuro' }).click();
      const dark = await paletteState();
      assertEqual(dark.attr, 'rose', 'Paleta se mantiene al cambiar de tema');
      assertEqual(dark.theme, 'dark', 'Tema oscuro activo');
      assertEqual(dark.purple, '#f18cbc', '--purple oscuro de Rosa');
      assertEqual(dark.primaryA, '#b43673', '--primary-a oscuro de Rosa');
      assertEqual(dark.brandRgb, '241,140,188', '--brand-rgb oscuro de Rosa');
      const activePressed = await group
        .locator('.palette-option.active')
        .getAttribute('aria-pressed');
      assertEqual(activePressed, 'true', 'Paleta activa accesible');

      // Recarga: el SSR ya fija data-palette y data-theme antes de hidratar.
      await page.reload({ waitUntil: 'domcontentloaded' });
      await group.waitFor({ state: 'visible', timeout: 15000 });
      const reloaded = await paletteState();
      assertEqual(reloaded.attr, 'rose', 'Paleta persiste tras recargar');
      assertEqual(reloaded.theme, 'dark', 'Tema persiste tras recargar');
      assertEqual(reloaded.purple, '#f18cbc', '--purple oscuro persiste');

      const serverHtml = await page.context().request.get(BASE_URL + '/login');
      const html = await serverHtml.text();
      assertIncludes(html, 'data-palette="rose"', 'HTML SSR con data-palette');
      assertIncludes(html, 'data-theme="dark"', 'HTML SSR con data-theme');

      await group.locator('.palette-option', { hasText: 'Violeta' }).scrollIntoViewIfNeeded();
      await group.locator('.palette-option', { hasText: 'Violeta' }).click();
      const violet = await paletteState();
      assertEqual(violet.attr, 'violet', 'Vuelta a Violeta');
      assertEqual(violet.storage, 'violet', 'Violeta guardada');
      const violetLight = await page.locator('.segmented button', { hasText: 'Claro' }).click();
      void violetLight;
      const lightViolet = await paletteState();
      assertEqual(lightViolet.purple, '#6246f5', '--purple base de Violeta');
      return '3 paletas + Violeta, claro/oscuro y SSR persistente verificados';
    },
  },
  {
    name: 'auth 401 negocio: contraseña incorrecta no renueva ni cierra sesión',
    viewport: VIEWPORTS.desktop,
    async run(page) {
      const json = (route, body, status = 200) =>
        route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      let refreshCount = 0;
      let passwordAttempts = 0;

      await page.addInitScript(() => {
        window.__sessionExpiredEvents = 0;
        window.addEventListener('withyouly:session-expired', () => {
          window.__sessionExpiredEvents += 1;
        });
      });
      await page.route(/\/auth\/refresh(\?|$)/, (route) => {
        refreshCount += 1;
        return json(route, { accessToken: `business-token-${refreshCount}` });
      });
      await page.route(/\/users\/me(\?|$)/, (route) => json(route, {}));
      await page.route(/\/characters\/me(\?|$)/, (route) =>
        json(route, { name: 'Tester', avatarUrl: null }),
      );
      await page.route(/\/auth\/mfa(\?|$)/, (route) =>
        json(route, { enabled: false, recoveryCodesRemaining: 0 }),
      );
      await page.route(/\/auth\/sessions(\?|$)/, (route) => json(route, []));
      await page.route(/\/users\/me\/password(\?|$)/, (route) => {
        passwordAttempts += 1;
        return json(
          route,
          { statusCode: 401, message: 'La contraseña actual no es correcta.' },
          401,
        );
      });

      await goto(page, '/cuenta/seguridad');
      const passwordForm = page.locator('form.card').first();
      await passwordForm.waitFor({ state: 'visible', timeout: 15000 });
      await passwordForm.locator('input[autocomplete="current-password"]').fill('incorrecta');
      await passwordForm.locator('input[autocomplete="new-password"]').nth(0).fill('NuevaClave123!');
      await passwordForm.locator('input[autocomplete="new-password"]').nth(1).fill('NuevaClave123!');
      await passwordForm.locator('button.primary[type="submit"]').click();

      const error = passwordForm.locator('.auth-error');
      await error.waitFor({ state: 'visible', timeout: 10000 });
      assertIncludes(
        await error.innerText(),
        'La contraseña actual no es correcta.',
        'Error de contraseña actual visible',
      );
      await page.waitForTimeout(150);
      assertEqual(passwordAttempts, 1, 'Un solo intento de cambio de contraseña');
      assertEqual(refreshCount, 1, 'No se llamó a /auth/refresh por el 401 de negocio');
      assertEqual(
        await page.evaluate(() => window.__sessionExpiredEvents),
        0,
        'Sin evento de sesión expirada',
      );
      assertEqual(await page.locator('.session-expired-modal').count(), 0, 'Sin modal de sesión expirada');
      return `401 negocio mostrado con sesión intacta; refresh=${refreshCount}`;
    },
  },
  {
    name: 'auth 401 sesión: renueva una vez, reintenta y conserva la sesión',
    viewport: VIEWPORTS.desktop,
    async run(page) {
      const json = (route, body, status = 200) =>
        route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      let refreshCount = 0;
      let usersMeAttempts = 0;
      let oldTokenAttempts = 0;
      let newTokenAttempts = 0;

      await page.addInitScript(() => {
        window.__sessionExpiredEvents = 0;
        window.addEventListener('withyouly:session-expired', () => {
          window.__sessionExpiredEvents += 1;
        });
      });
      await page.route(/\/auth\/refresh(\?|$)/, (route) => {
        refreshCount += 1;
        return json(route, { accessToken: `renewed-token-${refreshCount}` });
      });
      await page.route(/\/users\/me(\?|$)/, (route) => {
        usersMeAttempts += 1;
        const authorization = route.request().headers()['authorization'] ?? '';
        if (authorization === 'Bearer renewed-token-1') {
          oldTokenAttempts += 1;
          return json(
            route,
            { statusCode: 401, code: 'SESSION_EXPIRED', message: 'Sesión cerrada o expirada' },
            401,
          );
        }
        if (authorization === 'Bearer renewed-token-2') newTokenAttempts += 1;
        return json(route, {});
      });
      await page.route(/\/characters\/me(\?|$)/, (route) =>
        json(route, { name: 'Tester', avatarUrl: null }),
      );
      await page.route(/\/auth\/mfa(\?|$)/, (route) =>
        json(route, { enabled: false, recoveryCodesRemaining: 0 }),
      );
      await page.route(/\/auth\/sessions(\?|$)/, (route) => json(route, []));

      await goto(page, '/cuenta/seguridad');
      await page.locator('form.card').first().waitFor({ state: 'visible', timeout: 15000 });
      assertEqual(refreshCount, 2, 'Un único refresco compartido tras el 401 SESSION_EXPIRED');
      assert(oldTokenAttempts > 0, 'Debió intentarse con el token revocado');
      assertEqual(newTokenAttempts, oldTokenAttempts, 'Cada petición se reintentó exactamente una vez con el token nuevo');
      assertEqual(usersMeAttempts, oldTokenAttempts + newTokenAttempts, 'Sin reintentos adicionales');
      assertEqual(
        await page.evaluate(() => window.__sessionExpiredEvents),
        0,
        'Sin evento de sesión expirada al renovar correctamente',
      );
      assertEqual(await page.locator('.session-expired-modal').count(), 0, 'Sin modal');
      return `reintento correcto; refresh=${refreshCount}, peticiones=${usersMeAttempts}`;
    },
  },
  {
    name: 'auth 401 sesión fallida: limpia y muestra modal tras fallar el refresco',
    viewport: VIEWPORTS.desktop,
    async run(page) {
      const json = (route, body, status = 200) =>
        route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      let refreshCount = 0;

      await page.addInitScript(() => {
        window.__sessionExpiredEvents = 0;
        window.addEventListener('withyouly:session-expired', () => {
          window.__sessionExpiredEvents += 1;
        });
      });
      await page.route(/\/auth\/refresh(\?|$)/, (route) => {
        refreshCount += 1;
        if (refreshCount === 1) return json(route, { accessToken: 'initial-token' });
        return json(
          route,
          { statusCode: 401, code: 'SESSION_EXPIRED', message: 'Refresh token inválido o expirado' },
          401,
        );
      });
      await page.route(/\/users\/me(\?|$)/, (route) =>
        json(
          route,
          { statusCode: 401, code: 'SESSION_EXPIRED', message: 'Sesión cerrada o expirada' },
          401,
        ),
      );
      await page.route(/\/characters\/me(\?|$)/, (route) =>
        json(route, { name: 'Tester', avatarUrl: null }),
      );
      await page.route(/\/auth\/mfa(\?|$)/, (route) =>
        json(route, { enabled: false, recoveryCodesRemaining: 0 }),
      );
      await page.route(/\/auth\/sessions(\?|$)/, (route) => json(route, []));

      await goto(page, '/cuenta/seguridad');
      await page.locator('.session-expired-modal').waitFor({ state: 'visible', timeout: 15000 });
      assert(refreshCount >= 2, 'Debe intentarse al menos un refresco tras el 401 de sesión');
      assert(
        (await page.evaluate(() => window.__sessionExpiredEvents)) >= 1,
        'Debe emitirse el evento de sesión expirada',
      );
      return `modal mostrado tras refresco fallido; refresh=${refreshCount}`;
    },
  },
  {
    name: 'logout fallido: conserva sesión, muestra diálogo y Reintentar cierra de verdad',
    viewport: VIEWPORTS.desktop,
    async run(page) {
      const json = (route, body, status = 200) =>
        route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      let refreshCount = 0;
      let logoutAttempts = 0;
      let logoutSucceeded = false;

      // Fondo (árbol, emociones, notificaciones): evita 401 reales que no
      // pertenecen a este flujo y podrían pedir refrescos adicionales.
      await page.route(
        /^https:\/\/(?:api\.withyouly\.com|whityouly\.onrender\.com)\//,
        (route) => json(route, {}),
      );
      await page.route(/\/auth\/refresh(\?|$)/, (route) => {
        refreshCount += 1;
        if (logoutSucceeded) {
          return json(
            route,
            { statusCode: 401, code: 'SESSION_EXPIRED', message: 'No hay una sesión activa' },
            401,
          );
        }
        return json(route, { accessToken: 'logout-token' });
      });
      await page.route(/\/users\/me(\?|$)/, (route) => json(route, {}));
      await page.route(/\/characters\/me(\?|$)/, (route) =>
        json(route, { name: 'Tester', avatarUrl: null }),
      );
      await page.route(/\/auth\/logout(\?|$)/, (route) => {
        logoutAttempts += 1;
        if (logoutAttempts <= 3) return json(route, { message: 'Servidor no disponible' }, 429);
        logoutSucceeded = true;
        return json(route, { message: 'Sesión cerrada exitosamente.' });
      });

      await goto(page, '/cuenta/configuracion');
      const logoutButton = page.locator('.logout-row');
      await logoutButton.waitFor({ state: 'visible', timeout: 15000 });
      await logoutButton.click();

      const dialog = page.locator('.logout-failed-modal');
      await dialog.waitFor({ state: 'visible', timeout: 15000 });
      assertEqual(logoutAttempts, 3, 'Intento inicial + 2 reintentos antes de mostrar el diálogo');
      assertEqual(refreshCount, 1, 'El fallo de logout no renueva ni limpia la sesión');
      assertIncludes(page.url(), '/cuenta/configuracion', 'La navegación sigue autenticada');
      assertIncludes(await dialog.innerText(), 'No se pudo cerrar la sesión', 'Título del diálogo');

      await dialog.locator('button.primary').click();
      await page.waitForURL('**/login', { timeout: 15000 });
      assertEqual(logoutAttempts, 4, 'Reintentar hace una nueva petición de logout');
      assertEqual(logoutSucceeded, true, 'El servidor confirmó el cierre');

      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('#identifier').waitFor({ state: 'visible', timeout: 15000 });
      assertIncludes(page.url(), '/login', 'Tras recargar no hay re-login silencioso');
      assert(refreshCount >= 2, 'bootstrapSession consulta el refresco y recibe 401');
      return `diálogo tras 3 fallos, reintento OK y login estable; logout=${logoutAttempts}, refresh=${refreshCount}`;
    },
  },
];

const storyTest = {
  name: 'relato invitado: selector de idioma y sin desbordamiento',
  viewport: VIEWPORTS.mobile,
  async run(page) {
    if (!STORY_ID) {
      throw new SkipTest('define E2E_STORY_ID con un relato publico para ejecutar esta prueba');
    }

    await goto(page, '/relato/' + encodeURIComponent(STORY_ID));
    await page.locator('.guest-story').waitFor({ state: 'visible', timeout: 30000 });

    const select = await visibleLanguageSelect(page);
    const options = await optionTexts(select);
    assertEqual(options, ['Español', 'English'], 'Opciones del selector en el relato invitado');

    const mobile = await assertNoHorizontalOverflow(page, 'relato invitado a 390 px');

    await page.setViewportSize(VIEWPORTS.desktop);
    const desktop = await assertNoHorizontalOverflow(page, 'relato invitado a 1440 px');

    return '390 px: scrollWidth=' + mobile.docScrollWidth + '; 1440 px: scrollWidth=' + desktop.docScrollWidth;
  },
};

const authTests = [
  {
    name: 'feed EN: navegacion y saludo en ingles',
    viewport: VIEWPORTS.desktop,
    async run(page) {
      await goto(page, '/feed');
      await waitForHome(page, 'feed EN');

      await page.waitForFunction(
        () => document.documentElement.lang === 'en',
        undefined,
        { timeout: 8000 },
      );

      const nav = await page.locator('.left-rail').innerText();
      assertIncludes(nav, 'My space', 'Feed en ingles');
      assertIncludes(nav, 'Home', 'Feed en ingles');
      assertNotIncludes(nav, 'Mi espacio', 'Feed en ingles');
      assertNotIncludes(nav, 'Inicio', 'Feed en ingles');

      const greeting = (await page.locator('.welcome-row h1').innerText()).trim();
      assert(/^Hi,/.test(greeting), 'Saludo del feed: esperado "Hi, ...", obtenido "' + greeting + '"');

      return 'saludo="' + greeting + '"';
    },
  },
  {
    name: 'menu del relato EN: etiquetas en ingles y Escape lo cierra',
    viewport: VIEWPORTS.mobile,
    async run(page) {
      await goto(page, '/feed');
      await waitForHome(page, 'menu del relato');

      // El feed carga las tarjetas después del marco: esperamos al primer menú
      // antes de decidir que no hay relatos.
      await page
        .locator('.more-btn:visible')
        .first()
        .waitFor({ state: 'visible', timeout: 15000 })
        .catch(() => {});

      const more = page.locator('.more-btn:visible').first();
      if ((await more.count()) === 0) {
        throw new SkipTest('el feed no tiene relatos para abrir el menu');
      }

      await more.click();
      const sheet = page.locator('.sheet[role="dialog"]');
      await sheet.waitFor({ state: 'visible' });
      const sheetText = await sheet.innerText();

      for (const needle of ['Story options', 'Save story', 'Share story']) {
        assertIncludes(sheetText, needle, 'Menu del relato EN');
      }
      for (const needle of ['Opciones del relato', 'Guardar relato', 'Compartir relato']) {
        assertNotIncludes(sheetText, needle, 'Menu del relato EN');
      }

      await page.keyboard.press('Escape');
      await sheet.waitFor({ state: 'hidden' });
      return 'etiquetas EN y cierre con Escape';
    },
  },
  {
    name: 'preferencias: solo Español/English y paises en ingles',
    viewport: VIEWPORTS.desktop,
    async run(page) {
      await goto(page, '/cuenta/preferencias');
      await page.locator('#preferenceLanguage').waitFor({ state: 'visible', timeout: 35000 });

      const languages = await optionTexts(page.locator('#preferenceLanguage'));
      assertEqual(languages, ['Español', 'English'], 'Idiomas ofrecidos en preferencias');

      await page.waitForFunction(
        () => document.documentElement.lang === 'en',
        undefined,
        { timeout: 8000 },
      );

      const countries = await optionTexts(page.locator('#preferenceCountry'));
      assert(countries.length >= 15, 'Lista de paises demasiado corta: ' + countries.length + ' opciones');
      for (const needle of SPANISH_COUNTRIES) {
        assert(!countries.includes(needle), 'Pais en espanol en la lista EN: "' + needle + '"');
      }
      for (const needle of ['Peru', 'United States', 'Germany', 'Canada', 'France', 'Italy']) {
        assert(countries.includes(needle), 'Falta el pais en ingles "' + needle + '"');
      }

      return languages.length + ' idiomas, ' + countries.length + ' paises en ingles';
    },
  },
  {
    name: 'modal de emocion: Escape lo cierra',
    viewport: VIEWPORTS.mobile,
    async run(page) {
      await goto(page, '/mi-estado');
      const trigger = page.locator('.emotion-register50');
      await trigger.waitFor({ state: 'visible', timeout: 35000 });
      await trigger.scrollIntoViewIfNeeded();
      await trigger.click();

      const modal = page.locator('.mood-modal[role="dialog"]');
      await modal.waitFor({ state: 'visible' });

      const heading = (await modal.locator('h2').first().innerText()).trim();
      assert(heading.length > 0, 'El modal de emocion no tiene titulo');

      await page.keyboard.press('Escape');
      await modal.waitFor({ state: 'hidden' });
      return 'titulo="' + heading + '", cerrado con Escape';
    },
  },
];

async function attemptLogin(browser) {
  const started = Date.now();
  const context = await browser.newContext({
    viewport: VIEWPORTS.desktop,
    locale: 'es-ES',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(ACTION_TIMEOUT);
  page.setDefaultNavigationTimeout(NAV_TIMEOUT);
  const monitor = monitorPage(page);
  let apiOrigin = '';

  page.on('request', (request) => {
    try {
      const url = new URL(request.url());
      if (request.method() === 'POST' && url.pathname.endsWith('/auth/login')) {
        apiOrigin = url.origin;
      }
    } catch {
      /* URL no valida */
    }
  });

  try {
    await goto(page, '/login');
    await page.locator('#identifier').waitFor({ state: 'visible' });
    await page.fill('#identifier', EMAIL);
    await page.fill('#password', PASSWORD);
    await page.locator('form.reference-form button[type="submit"]').click();

    let outcome = null;
    const deadline = Date.now() + 40000;
    while (!outcome && Date.now() < deadline) {
      const pathname = new URL(page.url()).pathname;
      if (!pathname.startsWith('/login')) {
        outcome = { kind: 'ok', pathname };
        break;
      }
      if (await isVisible(page.locator('#mfa-code'))) {
        outcome = { kind: 'mfa' };
        break;
      }
      if (await isVisible(page.locator('.verify-code-form'))) {
        outcome = { kind: 'verify' };
        break;
      }
      const errorBox = page.locator('.auth-error').first();
      if (await isVisible(errorBox)) {
        outcome = { kind: 'error', text: (await errorBox.innerText()).trim() };
        break;
      }
      await sleep(250);
    }

    if (!outcome) {
      throw new Error('El login no termino en 40 s (sin redireccion, MFA, verificacion ni error visible)');
    }
    if (outcome.kind === 'error') {
      throw new Error('Login rechazado: ' + (outcome.text || 'sin mensaje'));
    }
    if (outcome.kind === 'mfa') {
      recordSkip('login', 'MFA activo: pide codigo de 6 digitos y no se proporciona E2E_MFA_CODE');
      await context.close().catch(() => {});
      return null;
    }
    if (outcome.kind === 'verify') {
      recordSkip('login', 'La cuenta exige verificacion por correo; bloqueado sin acceso al buzon');
      await context.close().catch(() => {});
      return null;
    }

    const warning = checkMonitor(monitor);
    await forceEnglish(context);
    await page.close().catch(() => {});

    recordPass(
      'login',
      'redirigio a ' + outcome.pathname + '; sesion unica para los tests autenticados',
      warning,
      Date.now() - started,
    );
    return { context, pathname: outcome.pathname, apiOrigin };
  } catch (error) {
    const shot = await screenshot(page, 'login');
    recordFail('login', error.message, shot, Date.now() - started);
    await context.close().catch(() => {});
    return null;
  }
}
async function revokeSession(context, apiOrigin) {
  let page;
  let uiError = null;

  try {
    page = await context.newPage();
    page.setDefaultTimeout(ACTION_TIMEOUT);
    page.setDefaultNavigationTimeout(NAV_TIMEOUT);
    await goto(page, '/feed');
    await page.locator('.home-screen').waitFor({ state: 'visible', timeout: 30000 });

    const avatar = page.locator('.topbar .avatar').first();
    await avatar.click();
    const sheet = page.locator('.sheet[role="dialog"]');
    await sheet.waitFor({ state: 'visible' });

    const logout = sheet.getByRole('button', { name: /^(Cerrar sesión|Log out)$/ });
    await logout.click();
    await page.waitForURL((url) => url.pathname.startsWith('/login'), { timeout: 20000 });
    console.log('\n  ' + dim('sesion de prueba revocada desde la interfaz'));
    return;
  } catch (error) {
    uiError = error;
  } finally {
    if (page) await page.close().catch(() => {});
  }

  if (apiOrigin) {
    try {
      const response = await context.request.post(apiOrigin + '/auth/logout', {
        headers: { Origin: BASE_URL, Referer: BASE_URL + '/' },
        timeout: 15000,
      });
      if (!response.ok()) {
        throw new Error('HTTP ' + response.status());
      }
      console.log('\n  ' + dim('sesion de prueba revocada por API'));
      return;
    } catch (error) {
      console.log(
        '\n  ' + yellow('aviso') + ': no se pudo revocar la sesion de prueba. Interfaz: ' +
          (uiError ? uiError.message : 'sin detalle') + '. API: ' + error.message,
      );
      return;
    }
  }

  console.log(
    '\n  ' + yellow('aviso') + ': no se pudo revocar la sesion de prueba: ' +
      (uiError ? uiError.message : 'sin detalle'),
  );
}
async function main() {
  console.log('Withyouly E2E smoke | ' + BASE_URL);
  console.log(
    'Chrome del sistema | ' + (HEADLESS ? 'headless' : 'visible') +
      ' | timeout navegacion ' + NAV_TIMEOUT + ' ms, acciones ' + ACTION_TIMEOUT + ' ms\n',
  );

  const executablePath = chromeCandidates()[0];
  const launchOptions = {
    headless: HEADLESS,
    args: ['--disable-dev-shm-usage'],
  };
  if (executablePath) {
    launchOptions.executablePath = executablePath;
  } else {
    launchOptions.channel = 'chrome';
  }

  console.log(executablePath ? 'Navegador: ' + executablePath + '\n' : 'Navegador: canal chrome\n');

  let browser;
  try {
    browser = await chromium.launch(launchOptions);
  } catch (error) {
    console.error(red('\u2717 FAIL') + '  No se pudo abrir Chrome: ' + error.message);
    process.exitCode = 1;
    return;
  }

  try {
    console.log('PUBLICAS');
    for (const test of publicTests) {
      await runTest(browser, test);
    }

    console.log('\nRELATO INVITADO');
    if (STORY_ID) {
      await runTest(browser, storyTest);
    } else {
      recordSkip(storyTest.name, 'define E2E_STORY_ID con un relato publico');
    }

    console.log('\nAUTENTICADAS (opcionales)');
    if (!EMAIL || !PASSWORD) {
      recordSkip('login', 'define E2E_EMAIL y E2E_PASSWORD para ejecutar los tests autenticados');
      for (const test of authTests) {
        recordSkip(test.name, 'requiere E2E_EMAIL y E2E_PASSWORD');
      }
    } else {
      const auth = await attemptLogin(browser);
      if (!auth) {
        for (const test of authTests) {
          recordSkip(test.name, 'no hay sesion autenticada (ver resultado de login)');
        }
      } else {
        if (auth.pathname.startsWith('/onboarding')) {
          for (const test of authTests) {
            recordSkip(test.name, 'la cuenta no tiene personaje (el login redirige a /onboarding)');
          }
        } else {
          for (const test of authTests) {
            await runTestInContext(auth.context, test);
          }
        }
        await revokeSession(auth.context, auth.apiOrigin);
      }
      if (auth) await auth.context.close().catch(() => {});
    }
  } finally {
    await browser.close().catch(() => {});
  }
  const total = results.pass + results.fail + results.skip;
  console.log('\nRESUMEN');
  console.log(
    total + ' pruebas | ' + green(results.pass + ' PASS') + ' | ' +
      (results.fail ? red(results.fail + ' FAIL') : results.fail + ' FAIL') + ' | ' +
      yellow(results.skip + ' SKIP'),
  );

  if (results.fail) {
    console.log('\n' + red('FALLOS'));
    for (const row of results.rows.filter((item) => item.status === 'FAIL')) {
      console.log('  ' + red('\u2717') + ' ' + row.name);
      console.log('    ' + row.detail);
      if (row.shot) console.log('    evidencia: ' + row.shot);
    }
  }

  if (results.skip) {
    console.log('\n' + yellow('OMITIDAS'));
    for (const row of results.rows.filter((item) => item.status === 'SKIP')) {
      console.log('  - ' + row.name + ': ' + row.detail);
    }
  }

  console.log(
    results.fail
      ? '\n' + red('Veredicto: FAIL') + ' - corrige los fallos antes de aceptar la entrega.'
      : '\n' + green('Veredicto: PASS') + ' - sin fallos en las pruebas ejecutadas.',
  );

  process.exitCode = results.fail ? 1 : 0;
}

await main();