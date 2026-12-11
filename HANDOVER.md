# Entrega llave en mano — Withyouly

Documento de coordinación y traspaso operativo. **No contiene contraseñas,
tokens ni cadenas de conexión.** Los valores reales viven en el entorno de cada
servicio y en el gestor de secretos.

Última actualización: **1 de diciembre de 2026**.

## 1. Estado real

Producto desplegado y operativo en producción:

- Web: `https://withyouly.com`
- API: `https://api.withyouly.com`
- Backend: NestJS 12 + Prisma 5.22 + PostgreSQL local en la VM + Redis local.
- Frontend: Next.js 16 (App Router) + React 19.
- Medios: almacenamiento local en la VM (`STORAGE_DRIVER=local`); S3/R2 + CDN
  sigue pendiente.
- Tests: **510 tests backend en 53 archivos, en verde**. El E2E actual solo
  cubre `GET /`.
- Lint: backend `oxlint` sin errores; frontend ESLint sin errores (quedan
  avisos de reglas de React 19).

Funciones principales implementadas: autenticación con refresh rotatorio,
sesiones y MFA; personajes y avatares; relatos con etapas, visibilidad y audio;
feed y descubrimiento; comentarios, acompañamiento, seguimiento, guardados y
**notificaciones en tiempo real (SSE)**; mapa emocional, diario, árbol, cápsulas,
cuidado y pulso; reportes, moderación, apelaciones, soporte y administración;
biblioteca de imágenes/audio; i18n español/inglés (parcial, ver riesgos).

No implementado: login con Google (solo modelo `OAuthIdentity`), panel de
analítica, estudio creativo con IA, música y búsqueda semántica. La búsqueda de
relatos filtra por título, no por el cuerpo de las etapas.

## 2. Entornos y accesos

| Pieza | Dato / estado |
|---|---|
| Web | `https://withyouly.com` (Next.js tras nginx) |
| API | `https://api.withyouly.com` (NestJS; escucha en loopback) |
| Base de datos | PostgreSQL local en la VM (`127.0.0.1:5432/withyouly`) |
| Redis | Local en la VM (`127.0.0.1:6379`) |
| Medios | `/srv/withyouly/media` (confirmar ruta en la VM) |
| DNS/correo | Hostinger |
| TLS | Let's Encrypt, TLS 1.3; certificado vigente hasta feb-2027 |
| Repositorio | `frontend/` + `backend/`; no versionar `.env` |

**Pendiente de confirmar antes de la entrega:** titulares y accesos a la VM,
DNS/Hostinger, repositorio, monitorización y buzón de seguridad. No hay
credenciales en este documento.

### Acceso directo / PWA

- Manifiesto en `/manifest.webmanifest` con `start_url: "/"`, `display:
  standalone`, iconos 192/512/maskable y `apple-touch-icon`.
- `/` y `/login` comprueban la cookie de refresco antes de pintar el acceso: con
  sesión válida redirigen a `/feed` (o `/onboarding`); sin sesión, a `/login`.
- La cookie `__Secure-wy_refresh` dura **30 días** (tope absoluto), es
  `HttpOnly`, `Secure`, `SameSite=None` y `Path=/auth`.
- Verificado simulando el relanzamiento del acceso directo: `/` con cookie →
  `/feed`; `/login` con cookie → `/feed`; `/` sin cookie → `/login`.
- **iOS:** si el acceso directo se crea después de iniciar sesión en Safari, iOS
  puede usar un contenedor de cookies distinto y pedir un inicio de sesión
  dentro de la PWA. Tras ese primer acceso, la sesión se conserva. Con la PWA
  instalada y sesión iniciada dentro de ella, el relanzamiento mantiene la
  sesión. A los 30 días hay que volver a entrar por el tope absoluto.

## 3. Despliegue

El runbook completo está en [`docs/OPERATIONS.md`](docs/OPERATIONS.md). Resumen:
1. Backup previo de base de datos y medios.
2. `npm ci`, `npm run build`, `npm test` y `npm run lint` en backend.
3. Migraciones con `prisma migrate deploy` en la fase de release. En producción
   la base es local; si algún día se usa Neon, emplea una URL directa sin
   `-pooler` para migrar.
4. Build del frontend con `NEXT_PUBLIC_API_URL=https://api.withyouly.com`.
5. Publicar el build (o cambiar `.next-live`), reiniciar los servicios
   (`withyouly-api`/`withyouly-web`, nombres a confirmar en la VM) y ejecutar
   los smoke tests.
6. Rollback: release anterior + restauración de BD si la migración fue
   incompatible.

`npm run start:prod` ejecuta `prisma migrate deploy && seed && node dist/main`.
Es idempotente, pero para producción se recomienda migrar/sembrar en el release
y arrancar solo `node dist/main.js`.

**Despliegue realizado:** 11 de diciembre de 2026, commit `91baa68`, con
migración `20261201120000_session_revoked_reason` aplicada y health 200.

## 4. Respaldos

- Script: `scripts/backup.sh`.
- Genera `withyouly-db-<UTC>.dump` (`pg_dump` custom) y
  `withyouly-media-<UTC>.tar.gz` (medios).
- Variables: `DATABASE_URL`, `MEDIA_DIR`, `BACKUP_DIR`, `RETENTION_DAYS`
  (14 por defecto), `BACKUP_PREFIX`, `SKIP_DB`, `SKIP_MEDIA`.
- No imprime secretos; usa `umask 077` y evita `set -x`.
- Retención local configurable; **falta copia externa cifrada** (rclone/restic/
  S3) y prueba de restauración periódica.
- PostgreSQL local: copias con `pg_dump` y prueba de restauración periódica.
- Si se migra a Neon, ofrece PITR/copias gestionadas: confirmar ventana y probar
  restauración en una rama nueva.
- Los medios locales no tienen copia fuera de la VM: es el mayor riesgo de
  pérdida de datos actual.

## 5. Límites y rotación de logs

- NestJS escribe a journald (systemd); no hay logging de peticiones ni rotación
  propia.
- nginx usa logrotate del sistema. Configurar `daily`, `rotate 14`, `compress`,
  `missingok`, `notifempty`.
- Limitar journald (`SystemMaxUse`, `MaxRetentionSec`) y comprobar con
  `journalctl --disk-usage`.
- **No registrar `$args` de `/media`**: las URLs firmadas son bearer de 24 h.
  Redactar `sig`/`exp` o usar `$uri` sin query.
- Los logs no deben contener cuerpos con datos personales ni secretos.

## 6. ffmpeg

- Requerido para convertir audio a MP3 mono 96 kbps y que suene en iPhone,
  Android y escritorio.
- Debe estar en el `PATH` del servicio systemd (`command -v ffmpeg`).
- Si falta o falla, el backend guarda el formato original y registra un aviso;
  algunos audios pueden no reproducirse en Safari/iOS.
- Instalación típica: `sudo apt install ffmpeg`. Verificar tras cada rebuild de
  la VM y en el arranque del servicio.

## 7. Monitorización y health

`GET /health` comprueba PostgreSQL con `SELECT 1` y responde 200
`{"status":"ok","db":"ok"}` o 503 si la base no responde. No expone secretos.
No hay métricas, trazas ni alertas versionadas; Redis y el directorio de medios
se comprueban aparte.

Recomendado antes de abrir al público:

- Alertas de 5xx, 429, latencia, disco (`df`), medios, certificado TLS y
  backups.
- Comprobación de `systemctl is-active`, `nginx -t` y `/health` en el despliegue.
- Revisión de logs de journal/nginx tras cada release.
- Añadir `PING` a Redis y comprobación de `MEDIA_LOCAL_DIR` al health si se
  quiere un readiness completo.

## 8. Riesgos residuales abiertos

1. **Medios locales en producción:** hay backup diario en la VM
   (`withyouly-media-backup.timer`) y copia manual, pero no hay CDN ni copia
   externa. Migrar a S3/R2 + CDN y probar restauración.
2. **Secretos/entornos:** el `.env` local apunta a una instancia Neon de
   desarrollo; producción usa PostgreSQL local. Rotar secretos, separar
   dev/prod y no ejecutar migraciones/seed desde un portátil.
3. **Medios firmados:** la URL cambia en cada respuesta (`exp` por segundo)
   mientras se cachea `immutable 1y`; se re-descargan imágenes/audios. Fijar
   `exp` por ventana o URL estable; el enlace bearer dura 24 h.
4. **E2E no versionado:** se ejecutaron pruebas externas (37 rutas × 2, SSE,
   refresh concurrente), pero no hay suite Playwright dentro del repositorio.
   Añadirla para que la regresión sea repetible.
5. **i18n parcial:** 36 de 44 pantallas siguen en español; el diccionario está
   completo y el plan está en `docs/I18N_PLAN.md`. No se debe prometer inglés
   completo hasta cerrar el recorrido P0.
6. **Legal:** `docs/PRIVACY_POLICY_DRAFT.md` es un borrador; faltan razón
   social, NIF, domicilio, retención y revisión legal. El registro aún enlaza a
   una guía, no a una política aprobada. Añadir condiciones del servicio.
7. **Correo:** DKIM sin localizar, DMARC en `p=none`, SPF `~all` y sin CAA;
   ver `EMAIL_SECURITY.md`.
8. **Redis sin fallback:** si `REDIS_URL` está definido y Redis cae, el
   throttler puede colgarse o devolver 500; añadir timeout, fallback y
   healthcheck.
9. **MFA administrativo:** el bloqueo de intentos MFA ya existe, pero solo
   SUPERADMIN exige MFA/step-up; ADMIN/MODERATOR no. Endurecer si se abren esos
   roles.
10. **Migraciones en arranque:** `start:prod` ejecuta migraciones y seed; en
    producción conviene migrar en release y arrancar solo `node dist/main.js`.
11. **Operación:** `www` no redirige a apex, `robots.txt` no está definido y no
    hay métricas/trazas. Son mejoras de exposición y observabilidad.

## 9. Pendientes externos

- **S3/R2 + CDN:** bucket privado, URLs presignadas, migración de objetos,
  backup versionado y política de lifecycle.
- **DNS/Hostinger:** DKIM, DMARC (cuarentena/reject), CAA y SPF `-all` cuando
  estén confirmados todos los emisores.
- **Legal:** `docs/PRIVACY_POLICY_DRAFT.md` (borrador completo) y condiciones
  del servicio; requiere completar datos del responsable y revisión legal.
- **i18n:** plan y prioridades en `docs/I18N_PLAN.md`; inglés funcional acotado
  con aviso visible.
- **Producto:** Google OAuth, analítica, estudio creativo/IA, música y búsqueda
  en el cuerpo de los relatos.
- **Accesos:** confirmar titulares de VM, DNS, Hostinger, repositorio y
  monitorización.

## 10. Verificación final (1 de diciembre de 2026)

| Prueba | Resultado |
|---|---|
| Backend build + tests | 510/510 en 53 archivos |
| Frontend build + lint | 0 errores (81 warnings) |
| Feed propio | El último relato propio reciente aparece primero con etiqueta «Reciente»; después, recomendaciones |
| «Estoy contigo» | El corazón se rellena en morado (`#6246F5`) al marcarlo, en feed y lector |
| Selector de idioma | «Español / English» completos en móvil (360/390), sin recorte ni desbordamiento |
| i18n | 2.540 claves ES/EN con paridad exacta y 0 claves usadas sin definir; todas las rutas de usuario y staff traducidas, incluida taxonomía visible |
| Preferencia de idioma | Solo Español/English, cambia la UI al instante y los países se muestran en el idioma activo |
| Idioma inicial | `Accept-Language` cuando no hay cookie; al iniciar sesión se aplica el idioma de la cuenta |
| Correos | Verificación, recuperación, contraseña, cambio de correo y baja en ES/EN según la cuenta |
| MFA staff | SUPERADMIN, ADMIN y MODERATOR exigen MFA en rutas de administración/moderación |
| E2E versionado | `npm run e2e`: 11/11 PASS en público y autenticado (login, feed, menú, preferencias, emoción) |
| E2E funcional ampliado | 17/17 flujos principales y 14/15 casos límite; los 2 fallos se corrigieron. Ver `docs/FUNCTIONAL_AUDIT_2026-12-03.md` |
| Correcciones funcionales | Visibilidad privada al editar, guardados persistentes, contadores activos, paginación/pausa de comentarios, búsqueda móvil, MFA con contraseña, sesiones revocadas |
| E2E ronda 3 | Onboarding completo, tarjeta visual, audio, etapas, compartir/descargar, seguridad de cuenta, baja reversible y MFA de staff: PASS. Ver `docs/E2E_ROUND3_2026-12-05.md` |
| Correcciones ronda 3 | Seguir desde perfil, iconos gigantes, baja sin expulsar sesión, export con fecha, guías accesibles, tabs móviles y avatares con carga diferida |
| Acceso de invitado | Feed y explorar públicos sin cuenta; publicar, comentar, apoyar, guardar, seguir o reportar piden registro. Ver `docs/GUEST_ACCESS.md` |
| Modo oscuro | Preferencia Claro/Oscuro/Sistema, botón en cabecera y control en Preferencias; aplica en servidor y persiste. Ver `docs/DARK_MODE.md` |
| Restauración | Dump real restaurado en base temporal: users 27, stories 25, sessions 120; base eliminada |
| Relato compartido | Selector de idioma visible también sin sesión; sin desbordamiento a 360 px |
| Modales | `Escape` cierra el registro de emoción y el modal de compartir |
| i18n pendiente | Mensajes del backend, correos transaccionales y categorías personalizadas nuevas; ver `docs/I18N_PLAN.md` |
| Rutas escritorio/móvil | 37 × 2, 0 incidencias, 0 desbordes |
| Notificaciones SSE | Seguir, comentar, acompañar, etapa y respuesta en 200–260 ms sin recargar |
| PWA / acceso directo | `/` y `/login` con cookie → `/feed`; sin cookie → `/login`; manifiesto e iconos 200 |
| Refresh concurrente | 3 refrescos simultáneos → 200/200/200; sesión viva |
| Logout | Refresh y `/users/me` posteriores → 401 |
| Invitado en perfil/ayuda | Sin modal falso de sesión |
| Admin | Todas las pestañas en escritorio y móvil; sin 5xx |
| `/health` | 200 con comprobación de PostgreSQL |
| Medios/audio | MP3 servido como `audio/mpeg`; reproducción verificada |
| Datos de prueba | Cuentas demo/QA eliminadas; backup previo conservado |

## 11. Checklist de entrega

- [x] Auditoría inicial de integración, producto, seguridad, backend y frontend.
- [x] Documentación operativa, agentes y script de backup.
- [x] Correcciones críticas/altas (privacidad, sesiones, notificaciones, UX).
- [x] Regresión E2E escritorio/móvil y SSE.
- [x] Verificación de seguridad y permisos (IDOR A/B, CORS, CSRF, medios).
- [ ] Restauración de backup probada en un entorno aislado.
- [ ] Política de privacidad aprobada y publicada; i18n P0 cerrado.
- [ ] Accesos y titulares confirmados; S3/CDN y DNS endurecidos.

## 12. Reglas de trabajo

- No se tocan cuentas, relatos ni archivos reales sin autorización.
- No se publican secretos, tokens ni datos personales.
- No se hace `git push`, no se despliega y no se reinician servicios desde una
  sesión de auditoría.
- Todo hallazgo debe incluir severidad, evidencia y criterio de aceptación.
