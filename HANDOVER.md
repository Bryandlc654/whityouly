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
- Tests: **509 tests backend en 53 archivos, en verde**. El E2E actual solo
  cubre `GET /`.
- Lint: backend `oxlint` sin errores; frontend ESLint sin errores (quedan
  avisos de reglas de React 19).

Funciones principales implementadas: autenticación con refresh rotatorio,
sesiones y MFA; personajes y avatares; relatos con etapas, visibilidad y audio;
feed y descubrimiento; comentarios, acompañamiento, seguimiento, guardados y
notificaciones; mapa emocional, diario, árbol, cápsulas, cuidado y pulso;
reportes, moderación, apelaciones, soporte y administración; biblioteca de
imágenes/audio; i18n español/inglés.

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
Neon, DNS/Hostinger, repositorio, monitorización y buzón de seguridad. No hay
credenciales en este documento.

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

**Esta auditoría no ha desplegado, reiniciado servicios ni hecho push.**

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

Estado actual: `GET /` devuelve una cadena estática; no comprueba PostgreSQL,
Redis ni almacenamiento. No hay métricas, trazas ni alertas versionadas.

Recomendado antes de abrir al público:

- `/health` con `SELECT 1`, `PING` a Redis y comprobación del directorio de
  medios; 503 si algo falla.
- Alertas de 5xx, 429, latencia, disco (`df`), medios, certificado TLS y
  backups.
- Comprobación de `systemctl is-active` y `nginx -t` en el despliegue.
- Revisión de logs de journal/nginx tras cada release.

## 8. Riesgos residuales abiertos

1. **Medios locales en producción:** sin CDN ni backup externo; se pierden si se
   recrea/limpia la VM y pueden llenar el disco. Migrar a S3/R2 + CDN.
2. **Cuentas demo públicas:** hay personajes demo en producción. Retirarlos o
   deshabilitar su login antes de una apertura pública.
3. **Secretos/entornos:** el `.env` local apunta a una instancia Neon y la
   configuración de referencia sugiere reutilizar los JWT en producción.
   Verificar, rotar y separar dev/prod; no ejecutar migraciones/seed desde un
   portátil.
4. **Sesiones:** carrera de refresh entre pestañas que puede revocar todas las
   sesiones; modal falso de “sesión expirada” en páginas públicas para
   invitados. Corregir antes de campaña.
5. **Medios firmados:** la URL cambia en cada respuesta (`exp` por segundo)
   mientras se cachea `immutable 1y`; se re-descargan imágenes/audios. Fijar
   `exp` por ventana o URL estable.
6. **E2E mínimo:** solo `GET /`; faltan auth, refresh, subida de audio, medios
   firmados y permisos.
7. **Rendimiento:** JSON de API sin gzip y HTTP/1.1; añadir gzip/HTTP/2,
   `Access-Control-Max-Age` y revisar `client_max_body_size`.
8. **Correo:** DKIM sin localizar, DMARC en `p=none`, SPF `~all` y sin CAA;
   ver `EMAIL_SECURITY.md`.
9. **Migraciones:** el esquema no tiene `directUrl`; el `.env` usa pooler. El
   próximo `prisma migrate deploy` puede fallar con PgBouncer.
10. **Readiness:** `/health` no existe; un 200 de `/` no prueba que la BD esté
    disponible.
11. **Redis sin fallback:** si `REDIS_URL` está definido y Redis cae, el
    throttler puede colgarse o devolver 500; añadir timeout, fallback y
    healthcheck.

## 9. Pendientes externos

- **S3/R2 + CDN:** bucket privado, URLs presignadas, migración de objetos,
  backup versionado y política de lifecycle.
- **DNS/Hostinger:** DKIM, DMARC (cuarentena/reject), CAA y SPF `-all` cuando
  estén confirmados todos los emisores.
- **Legal:** política de privacidad, términos, retención, edad mínima, avisos de
  crisis y tratamiento de datos sensibles. Requiere revisión legal; no se
  inventan textos ni plazos.
- **i18n:** revisión de textos es/en y correos transaccionales.
- **Producto:** Google OAuth, analítica, estudio creativo/IA, música y búsqueda
  en el cuerpo de los relatos.
- **Accesos:** confirmar titulares de VM, Neon, DNS, Hostinger, repositorio y
  monitorización.

## 10. Checklist de entrega

- [x] Auditoría inicial de integración e infraestructura.
- [x] Documentación operativa (`README.md`, `HANDOVER.md`,
  `docs/OPERATIONS.md`, `EMAIL_SECURITY.md`) y script de backup.
- [ ] Correcciones críticas/altas (medios, secretos, demo, sesiones).
- [ ] Regresión E2E escritorio/móvil.
- [ ] Verificación de seguridad y permisos.
- [ ] Restauración de backup probada.
- [ ] Informe final y entrega de accesos.

## 11. Reglas de trabajo

- No se tocan cuentas, relatos ni archivos reales sin autorización.
- No se publican secretos, tokens ni datos personales.
- No se hace `git push`, no se despliega y no se reinician servicios desde una
  sesión de auditoría.
- Todo hallazgo debe incluir severidad, evidencia y criterio de aceptación.
