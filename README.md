# Withyouly

Plataforma social de expresión y acompañamiento con identidad seudónima. Cada
persona tiene una cuenta privada y un personaje público; las historias pueden
evolucionar por etapas, acompañarse, comentarse y guardarse sin exponer la
identidad real.

**Estado:** producto desplegado en producción. Web y API están operativas; el
núcleo social (relatos, feed, comentarios, seguimiento, notificaciones,
moderación y espacio emocional) está implementado. Quedan pendientes externos
de infraestructura, correo y legales que se detallan al final.

- Web: `https://withyouly.com`
- API: `https://api.withyouly.com`
- Repositorio: `frontend/` (Next.js) + `backend/` (NestJS)
- Operación: [`docs/OPERATIONS.md`](docs/OPERATIONS.md)
- Entrega y riesgos: [`HANDOVER.md`](HANDOVER.md)

## Arquitectura

```text
Navegador
   │  HTTPS 443
   ▼
nginx  ──────────────►  Next.js (web, App Router)
   │                         │  fetch HTTPS + cookies
   └──────────────────►  NestJS API (loopback)
                             ├── PostgreSQL (local en producción; Neon para desarrollo)
                             ├── Redis (opcional: rate limit/cuotas)
                             ├── almacenamiento local de medios
                             │   (ruta recomendada /srv/withyouly/media;
                             │    S3/R2 pendiente)
                             └── ffmpeg (transcodificación de audio)
```

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind.
  El access token vive en memoria; el refresh token viaja en una cookie
  `httpOnly` `__Secure-wy_refresh` (`Secure`, `SameSite=None`, `Path=/auth`).
- **Backend:** NestJS 12, Prisma 5.22, PostgreSQL, Redis opcional, `sharp` para
  imágenes, `ffmpeg` para audio, Nodemailer, `helmet`, `class-validator`,
  `@nestjs/throttler` y Vitest.
- **Medios:** imágenes re-codificadas a WebP; audio convertido a MP3 mono
  96 kbps. Los archivos de la biblioteca se sirven con URL firmada temporal;
  los avatares son públicos.
- **Seguridad:** CORS con lista blanca, CSRF por `Origin` en rutas con cookie,
  rate limiting global y por ruta, validación estricta de DTOs, cabeceras
  `helmet`/CSP/HSTS y bloqueo de intentos de login.

## Requisitos

- **Node.js 20+** (recomendado 20.9+; Next.js 16 no soporta versiones antiguas).
- **PostgreSQL 14+** o una instancia gestionada (Neon).
- **Redis** opcional. Sin Redis, los bloqueos, cuotas y rate limits viven en
  memoria del proceso: se reinician al desplegar y no se comparten entre
  instancias.
- **ffmpeg** en el `PATH` para publicar audio. Sin ffmpeg se guarda el formato
  original y algunos audios pueden fallar en Safari/iOS.
- `npm` (el repositorio usa `package-lock.json`; usa `npm ci`).

## Puesta en marcha

### 1. Backend

```bash
cd backend
npm ci
cp .env.example .env
# Edita .env: DATABASE_URL, JWT_SECRET, CORS_ORIGINS y FRONTEND_URL.
# Para migrar usa una URL directa (sin -pooler). El soporte de
# DIRECT_DATABASE_URL/directUrl está pendiente; no migres producción desde aquí.
npx prisma migrate deploy
npm run seed
npm run start:dev          # API en http://localhost:3000
```

Swagger está disponible solo fuera de producción en `http://localhost:3000/api/docs`.

Para el frontend local, el `.env.example` del backend ya asume
`FRONTEND_URL=http://localhost:3001` y `CORS_ORIGINS=http://localhost:3001`.

### 2. Frontend

```bash
cd frontend
npm ci
# .env.local:
# NEXT_PUBLIC_API_URL=http://localhost:3000
PORT=3001 npm run dev      # http://localhost:3001
```

En PowerShell:

```powershell
$env:PORT=3001; npm run dev
```

No uses el `.env` local contra la base de datos de producción. Para producción,
las variables viven en el entorno del servicio, nunca en el repositorio.

## Comandos

### Backend

| Comando | Uso |
|---|---|
| `npm run start:dev` | Desarrollo con recarga |
| `npm run build` | Compilar a `dist/` |
| `npm run start` | Ejecutar Nest en modo desarrollo |
| `npm run start:prod` | `prisma migrate deploy && seed && node dist/main` |
| `npm test` | Tests unitarios (Vitest) |
| `npm run test:e2e` | E2E mínimo; requiere base de datos |
| `npm run test:cov` | Cobertura |
| `npm run lint` | `oxlint` |
| `npx prisma migrate deploy` | Aplicar migraciones (usa URL directa) |
| `npm run seed` | Catálogos base (idempotente) |

**Tests:** 510 tests en 53 archivos, todos en verde. El E2E actual solo cubre
`GET /`; no lo ejecutes contra producción.

`start:prod` ejecuta migraciones y seed en cada arranque. En producción es
preferible migrar/sembrar en la fase de release y arrancar solo
`node dist/main.js`; ver `docs/OPERATIONS.md`.

### Frontend

| Comando | Uso |
|---|---|
| `npm run dev` | Desarrollo |
| `npm run build` | Build de producción |
| `npm run start` | Servir el build |
| `npm run lint` | ESLint |

## Variables de entorno

La referencia completa y comentada está en `backend/.env.example` y
`frontend/.env.local.example`. Las esenciales:

| Variable | Notas |
|---|---|
| `DATABASE_URL` | PostgreSQL. Con pooler de Neon añade `pgbouncer=true&connection_limit=3&sslmode=require`. Para migrar, usa una URL directa (sin `-pooler`); `DIRECT_DATABASE_URL`/`directUrl` está pendiente de implementar |
| `JWT_SECRET` | Obligatorio, aleatorio y largo. No reutilizar entre entornos |
| `JWT_REFRESH_SECRET` | Recomendado; si falta se deriva del anterior |
| `JWT_ACCESS_EXPIRES_IN` | Por defecto `15m` |
| `JWT_REFRESH_EXPIRES_IN` | Por defecto `30d` |
| `COOKIE_SECURE` / `COOKIE_SAMESITE` | En producción `true` / `none` para web y API en dominios distintos |
| `CORS_ORIGINS` / `FRONTEND_URL` | Dominios reales; no incluir `localhost` en producción |
| `REDIS_URL` | Opcional; recomendado para rate limiting compartido |
| `STORAGE_DRIVER` | `local` o `s3`; en producción se recomienda S3/R2 + CDN |
| `PUBLIC_MEDIA_BASE_URL` | Base pública de los medios (`https://api.withyouly.com/media` o CDN) |
| `MAIL_*` | SMTP transaccional; sin `MAIL_HOST` el correo solo se registra en logs |
| `MEDIA_URL_SECRET` | Firma de URLs de medios; si falta se deriva de `JWT_SECRET` |
| `NEXT_PUBLIC_API_URL` | URL de la API en el build del frontend |

Nunca subas `.env` ni dumps al repositorio. Rota los secretos si sospechas que
se han compartido entre desarrollo y producción.

## Funciones implementadas

| Área | Estado |
|---|---|
| Autenticación | Registro, verificación por correo/código, login, refresh con rotación, sesiones por dispositivo, MFA TOTP, recuperación, cambio de correo y baja reversible |
| Personajes | Creación, perfil público, seudónimo, intereses, avatar (WebP), privacidad básica |
| Relatos | Crear, editar, borrar, publicar/retirar, borradores, visibilidad, etapas evolutivas, imagen y audio por etapa, categorías/emociones/etiquetas |
| Feed y descubrimiento | Feed personalizado: el último relato propio reciente se fija arriba y después se muestran recomendaciones, seguidos y novedades; tendencias, destacados y personajes recomendados |
| Social | Comentarios y respuestas, acompañamiento, seguimiento de personajes/relatos, guardados privados y notificaciones en tiempo real (SSE) |
| Espacio personal | Mapa emocional, diario, árbol, cápsulas, actividades de cuidado y pulso comunitario |
| Moderación | Reportes, cola de moderación, acciones sobre contenido, apelaciones, soporte y auditoría |
| Administración | Usuarios/roles/estado, archivos, taxonomía, destacados y resumen |
| Archivos | Biblioteca de imágenes con cuotas, audio con transcodificación y borrado protegido |
| PWA | Acceso directo con manifiesto, iconos y sesión persistente (30 días) |
| i18n | Español por defecto; inglés parcial (plan en `docs/I18N_PLAN.md`) |

**No implementado todavía:** login con Google (solo existe el modelo
`OAuthIdentity`), panel de analítica, estudio creativo con IA, música y
búsqueda semántica. La búsqueda de relatos filtra por título, no por el cuerpo
de las etapas.

## Seguridad y sesiones

- Access token de 15 minutos en memoria; refresh de 30 días en cookie
  `httpOnly` `__Secure-wy_refresh`, con rotación y detección de reutilización.
- Contraseñas con bcrypt coste 12 y comprobación opcional contra filtraciones.
- Rate limiting global de 100 peticiones/minuto y límites específicos en auth,
  subidas, relatos y comentarios.
- CORS con lista blanca; `CsrfOriginGuard` en refresh/logout.
- Medios de biblioteca con firma HMAC y caducidad (24 h por defecto); avatares
  públicos. Los archivos se sirven con `nosniff` y CSP `sandbox`.
- Swagger no se publica en producción.

## Despliegue, respaldos y operación

Producción corre en una VM con nginx delante de Next.js y NestJS; la API
escucha en loopback y nginx es la única entrada. El despliegue, systemd, nginx,
PostgreSQL, Redis, backups, restauración, rotación de logs, chequeo de disco y
smoke tests están en [`docs/OPERATIONS.md`](docs/OPERATIONS.md).

- Copia de base de datos y medios: `scripts/backup.sh` (retención configurable
  con `RETENTION_DAYS`; no imprime secretos).
- El almacenamiento actual de medios es local en la VM. S3/R2 + CDN y la copia
  externa de backups son pendientes de infraestructura.
- El endpoint `/` de la API es una comprobación estática; un `/health` real con
  PostgreSQL/Redis/almacenamiento está pendiente.

## Limitaciones conocidas y pendientes

1. **Medios locales:** se pierden si se recrea la VM o se limpia el directorio;
   no hay CDN ni copia externa todavía. Migrar a S3/R2 con bucket privado.
2. **Cuentas de demostración:** hay personajes demo públicos en producción.
   Deben retirarse o deshabilitarse antes de una apertura pública.
3. **Secretos y entornos:** no reutilizar el `.env` de desarrollo contra la base
   de datos de producción. Rotar secretos compartidos.
4. **E2E mínimo:** solo `GET /`; faltan flujos de auth, refresh, subida de audio,
   medios firmados y permisos.
5. **Observabilidad:** sin `/health` real, métricas, trazas ni alertas de disco.
6. **Correo:** DKIM/DMARC/CAA pendientes; ver [`EMAIL_SECURITY.md`](EMAIL_SECURITY.md).
7. **Rendimiento:** HTTP/1.1 y JSON sin comprimir; revisar gzip/HTTP/2 y
   `Access-Control-Max-Age` en nginx/API.
8. **Riesgos de sesión conocidos:** carrera de refresh entre pestañas y modal de
   “sesión expirada” en páginas públicas para invitados; ver `HANDOVER.md`.

## Documentos

- [`HANDOVER.md`](HANDOVER.md) — estado, entornos, riesgos y pendientes de entrega.
- [`docs/OPERATIONS.md`](docs/OPERATIONS.md) — runbook de producción.
- [`EMAIL_SECURITY.md`](EMAIL_SECURITY.md) — SPF, DKIM, DMARC y CAA.
- [`modelo_base_datos.md`](modelo_base_datos.md) — diseño de datos.
- [`roadmap_backend.md`](roadmap_backend.md) — hoja de ruta.
