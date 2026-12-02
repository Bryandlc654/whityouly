#!/usr/bin/env node
/**
 * Comprueba el diccionario i18n:
 *  1. Paridad de claves ES/EN en cada bloque (`messages.ts` y `extras/*.ts`).
 *  2. Paridad global (unión de todos los bloques).
 *  3. Claves `t('...')` literales usadas en `src` que no existen en el diccionario.
 *
 * Sale con código 1 y un resumen legible si encuentra diferencias.
 * Uso: npm run i18n:check
 */
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const i18nDir = join(projectRoot, 'src', 'lib', 'i18n');
const extrasDir = join(i18nDir, 'extras');
const srcDir = join(projectRoot, 'src');

const errors = [];
const warnings = [];

const plural = (count, one, many) => (count === 1 ? one : many);

/** Cuenta líneas hasta un índice para ubicar la clave en el archivo. */
function lineAt(source, index) {
  return (source.slice(0, index).match(/\n/g) ?? []).length + 1;
}

/**
 * Devuelve el contenido entre llaves desde `startIndex`, ignorando llaves que
 * aparecen dentro de cadenas o comentarios.
 */
function readObject(source, startIndex) {
  const open = source.indexOf('{', startIndex);
  if (open === -1) return null;

  let depth = 0;
  let quote = null;

  for (let i = open; i < source.length; i += 1) {
    const char = source[i];

    if (quote) {
      if (char === '\\') {
        i += 1;
      } else if (char === quote) {
        quote = null;
      }
      continue;
    }

    if (char === '/' && source[i + 1] === '/') {
      const end = source.indexOf('\n', i);
      if (end === -1) break;
      i = end;
      continue;
    }

    if (char === '/' && source[i + 1] === '*') {
      const end = source.indexOf('*/', i + 2);
      if (end === -1) break;
      i = end + 1;
      continue;
    }

    if (char === "'" || char === '"' || char === '`') {
      quote = char;
      continue;
    }

    if (char === '{') depth += 1;
    if (char === '}') {
      depth -= 1;
      if (depth === 0) return { body: source.slice(open + 1, i), line: lineAt(source, open + 1) };
    }
  }

  return null;
}

/** Extrae las claves de un bloque de diccionario con su línea. */
function parseBlock(body, startLine) {
  const keys = new Map();
  const duplicates = [];
  const entry = /'((?:[^'\\]|\\.)+)'\s*:\s*'(?:[^'\\]|\\.)*'/g;

  let match;
  while ((match = entry.exec(body))) {
    const key = match[1];
    const line = startLine + (body.slice(0, match.index).match(/\n/g) ?? []).length;

    if (keys.has(key)) duplicates.push({ key, line });
    else keys.set(key, line);
  }

  return { keys, duplicates };
}

/** Bloques de `messages.ts`: esBase / enBase. */
function messagesBlocks() {
  const file = join(i18nDir, 'messages.ts');
  const source = readFileSync(file, 'utf8');
  const blocks = [];

  for (const [name, language] of [
    ['esBase', 'es'],
    ['enBase', 'en'],
  ]) {
    const marker = source.indexOf(`const ${name}`);
    if (marker === -1) {
      errors.push(`messages.ts: no se encontró el bloque "${name}".`);
      continue;
    }

    const object = readObject(source, marker);
    if (!object) {
      errors.push(`messages.ts: el bloque "${name}" no está bien formado.`);
      continue;
    }

    blocks.push({
      file: 'src/lib/i18n/messages.ts',
      group: 'base',
      name,
      language,
      ...parseBlock(object.body, object.line),
    });
  }

  return blocks;
}

/** Bloques de `extras/*.ts` con nombres tipo `feedEs` / `feedEn`. */
function extrasBlocks() {
  const blocks = [];

  for (const entry of readdirSync(extrasDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.ts')) continue;

    const file = `src/lib/i18n/extras/${entry.name}`;
    const source = readFileSync(join(extrasDir, entry.name), 'utf8');
    const declaration = /export const (\w+?)(Es|En)\b/g;

    let match;
    while ((match = declaration.exec(source))) {
      const [, group, suffix] = match;
      const object = readObject(source, match.index);
      if (!object) {
        errors.push(`${file}: el bloque "${match[1]}" no está bien formado.`);
        continue;
      }

      blocks.push({
        file,
        group,
        name: match[1] + suffix,
        language: suffix === 'Es' ? 'es' : 'en',
        ...parseBlock(object.body, object.line),
      });
    }
  }

  return blocks;
}

/** Recorre `src` y devuelve los archivos TypeScript. */
function sourceFiles(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...sourceFiles(full));
    else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
  }
  return files;
}

const blocks = [...messagesBlocks(), ...extrasBlocks()];
const label = (block) => `${block.file.replace('src/lib/i18n/', '')} (${block.name})`;

// Paridad dentro de cada grupo (feed Es/En, base Es/En, …).
const groups = new Map();
for (const block of blocks) {
  const current = groups.get(block.group) ?? {};
  current[block.language] = block;
  groups.set(block.group, current);
}

const esKeys = new Set();
const enKeys = new Set();

for (const [group, pair] of groups) {
  if (!pair.es || !pair.en) {
    errors.push(`El bloque "${group}" no tiene versión ${!pair.es ? 'ES' : 'EN'}.`);
    continue;
  }

  for (const key of pair.es.keys.keys()) esKeys.add(key);
  for (const key of pair.en.keys.keys()) enKeys.add(key);

  const missingInEn = [...pair.es.keys.keys()].filter((key) => !pair.en.keys.has(key));
  const missingInEs = [...pair.en.keys.keys()].filter((key) => !pair.es.keys.has(key));

  if (missingInEn.length > 0) {
    errors.push(
      `${label(pair.en)}: ${plural(missingInEn.length, 'falta 1 clave', `faltan ${missingInEn.length} claves`)} que sí están en ES → ${missingInEn
        .slice(0, 8)
        .map((key) => `"${key}"`)
        .join(', ')}${missingInEn.length > 8 ? '…' : ''}`,
    );
  }

  if (missingInEs.length > 0) {
    errors.push(
      `${label(pair.es)}: ${plural(missingInEs.length, 'falta 1 clave', `faltan ${missingInEs.length} claves`)} que sí están en EN → ${missingInEs
        .slice(0, 8)
        .map((key) => `"${key}"`)
        .join(', ')}${missingInEs.length > 8 ? '…' : ''}`,
    );
  }

  for (const block of [pair.es, pair.en]) {
    for (const duplicate of block.duplicates) {
      warnings.push(`${label(block)}: clave duplicada "${duplicate.key}" (línea ${duplicate.line}).`);
    }
  }
}

// Paridad global (equivale al diccionario fusionado de `messages.ts`).
const globalMissingInEn = [...esKeys].filter((key) => !enKeys.has(key));
const globalMissingInEs = [...enKeys].filter((key) => !esKeys.has(key));

if (globalMissingInEn.length > 0) {
  errors.push(
    `Global: ${plural(globalMissingInEn.length, '1 clave solo existe', `${globalMissingInEn.length} claves solo existen`)} en ES → ${globalMissingInEn
      .slice(0, 8)
      .map((key) => `"${key}"`)
      .join(', ')}${globalMissingInEn.length > 8 ? '…' : ''}`,
  );
}

if (globalMissingInEs.length > 0) {
  errors.push(
    `Global: ${plural(globalMissingInEs.length, '1 clave solo existe', `${globalMissingInEs.length} claves solo existen`)} en EN → ${globalMissingInEs
      .slice(0, 8)
      .map((key) => `"${key}"`)
      .join(', ')}${globalMissingInEs.length > 8 ? '…' : ''}`,
  );
}

// Claves `t('…')` literales usadas en pantalla.
const usage = new Map();
const callPattern = /\bt\(\s*'((?:[^'\\]|\\.)+)'/g;
const scannedFiles = sourceFiles(srcDir);

for (const file of scannedFiles) {
  if (file.endsWith(join('lib', 'i18n', 'messages.ts'))) continue;

  const source = readFileSync(file, 'utf8');
  let match;
  while ((match = callPattern.exec(source))) {
    const key = match[1];
    if (!key.includes('.')) continue;
    if (!usage.has(key)) {
      usage.set(key, {
        file: relative(projectRoot, file).replace(/\\/g, '/'),
        line: lineAt(source, match.index),
      });
    }
  }
}

for (const [key, location] of usage) {
  if (!esKeys.has(key)) {
    errors.push(`${location.file}:${location.line} · t('${key}') no está definida en el diccionario.`);
  }
}

// Resumen.
console.log('i18n · paridad de diccionarios\n');

console.log('Bloques');
const sorted = [...blocks].sort((a, b) =>
  a.file === b.file ? a.language.localeCompare(b.language) : a.file.localeCompare(b.file),
);
for (const block of sorted) {
  console.log(
    `  ${label(block).padEnd(44)} ${block.language.toUpperCase()} ${String(block.keys.size).padStart(5)} claves`,
  );
}

console.log('\nGlobal');
console.log(`  claves ES: ${esKeys.size}`);
console.log(`  claves EN: ${enKeys.size}`);

console.log('\nUso en pantalla');
console.log(
  `  ${usage.size} ${plural(usage.size, 'clave', 'claves')} t('…') ${plural(
    usage.size,
    'literal',
    'literales',
  )} en ${scannedFiles.length} archivos`,
);

if (warnings.length > 0) {
  console.log(`\nAvisos (${warnings.length})`);
  for (const warning of warnings) console.log(`  · ${warning}`);
}

if (errors.length > 0) {
  console.log(`\nErrores (${errors.length})`);
  for (const error of errors) console.log(`  ✗ ${error}`);
  console.log(
    `\nResultado: ${errors.length} ${plural(errors.length, 'error', 'errores')}. Revisa las claves indicadas.`,
  );
  process.exit(1);
}

console.log('\n✔ Paridad ES/EN correcta y todas las claves usadas están definidas.');
