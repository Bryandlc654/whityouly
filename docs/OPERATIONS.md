# Operación de Withyouly

Runbook para la VM de producción. No contiene secretos: los valores reales viven
en `/etc/withyouly/*.env` (permisos `600`) o en el gestor de secretos.

> **Alcance y estado.** Producción verificada el 1 de diciembre de 2026:
> `https://withyouly.com` (Next.js) y `https://api.withyouly.com` (NestJS) tras
> nginx; PostgreSQL local en la VM; Redis local; TLS 1.3 con Let's Encrypt; la API
> sirve los medios con `STORAGE_DRIVER=local`. Los nombres de servicio, rutas y
> puertos de este documento son la plantilla recomendada: confírmalos con
> `systemctl cat`, `nginx -T` y `ss -ltnp` antes de ejecutar nada.

## 1. Inventario mínimo

| Pieza | Comprobación |
|---|---|
| Web Next.js | `systemctl status withyouly-web` · `ss -ltnp` |
| API NestJS | `systemctl status withyouly-api` · escucha en loopback |
| nginx | `systemctl status nginx` · `nginx -T` |
| PostgreSQL | `psql "$DATABASE_URL" -c 'select 1'` |
| Redis (opcional) | `redis-cli -u "$REDIS_URL" ping` |
| Medios locales | `du -sh /srv/withyouly/media` |
| Certificado | `openssl s_client -connect withyouly.com:443 -servername withyouly.com` |

Rutas recomendadas: `/srv/withyouly/{backend,frontend,media}`,
`/etc/withyouly/{api.env,web.env,backup.env}`. Si el layout real difiere,
ajusta los comandos; no cambies rutas en caliente sin ventana.

## 2. systemd

Comandos habituales:

```bash
sudo systemctl status withyouly-api withyouly-web nginx --no-pager
sudo systemctl restart withyouly-api
sudo systemctl restart withyouly-web
sudo journalctl -u withyouly-api -n 200 --no-pager
sudo journalctl -u withyouly-web -n 200 --no-pager
sudo systemctl daemon-reload
```

Plantilla mínima de unidad (ajusta usuario, rutas y `ExecStart`):

```ini
[Unit]
Description=Withyouly API
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=withyouly
Group=withyouly
WorkingDirectory=/srv/withyouly/backend
EnvironmentFile=/etc/withyouly/api.env
ExecStart=/usr/bin/node dist/main.js
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/srv/withyouly/media
LimitNOFILE=65535
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
```

Para la web, mismo patrón con `WorkingDirectory=/srv/withyouly/frontend`,
`EnvironmentFile=/etc/withyouly/web.env` y `ExecStart=/usr/bin/npm run start`
(`PORT=3001`). Si usas el esquema `.next-live`, el `ExecStart` debe apuntar al
enlace estable y el cambio de enlace debe ir seguido de `systemctl restart`.

Si `STORAGE_DRIVER=local`, define en `api.env`
`MEDIA_LOCAL_DIR=/srv/withyouly/media` y
`PUBLIC_MEDIA_BASE_URL=https://api.withyouly.com/media`. Sin
`MEDIA_LOCAL_DIR`, los archivos se escriben en
`WorkingDirectory/uploads/media` y el `ReadWritePaths` de la unidad no coincide.

Comprobaciones tras un cambio de unidad:

```bash
sudo systemctl daemon-reload
sudo systemctl restart withyouly-api withyouly-web
sudo systemctl is-active withyouly-api withyouly-web
```

## 3. nginx

```bash
sudo nginx -t
sudo systemctl reload nginx
sudo nginx -T | less          # configuración efectiva
```

Checklist de la configuración (verificar, no asumir):

- `client_max_body_size` por encima de 10 MB + multipart. El backend acepta
  10 MiB de audio; `12m` es un valor seguro. Un 413 de nginx no lleva CORS y el
  navegador lo muestra como error de red.
- `proxy_read_timeout` y `proxy_send_timeout` ≥ 180 s para subidas de audio y
  transcodificación con ffmpeg.
- `gzip on; gzip_types application/json application/javascript text/css ...;`
  El HTML de Next ya va comprimido; el JSON de la API no.
- HTTP/2: `http2 on;` (nginx ≥ 1.25.1) o `listen 443 ssl http2;` (anterior).
- **SSE de notificaciones** (`/notifications/stream`): `proxy_buffering off;
  proxy_cache off; proxy_read_timeout 1h; proxy_set_header Connection '';` y
  `add_header X-Accel-Buffering no always;`. Sin esto, nginx puede retener los
  eventos y la campana no se actualiza en tiempo real. Ya está aplicado y
  verificado con eventos de seguir/comentar/acompañar/etapa/respuesta.
- Una sola capa de cabeceras. Si nginx y Next emiten HSTS/XFO/XCTO/Referrer/
  Permissions, usa `proxy_hide_header` para las duplicadas o elimina las de
  nginx. No ocultes la CSP si solo la emite Next.
- `log_format` sin `$args` para `/media` (o redacción de `sig`/`exp`): las URLs
  firmadas son bearer de 24 h y no deben quedar en logs.
- `limit_req` para `/auth/` y, si procede, para `/media/`. El rate limiting de
  la app es global (100/min) y por ruta; nginx es la primera barrera.
- `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;` y
  `TRUST_PROXY=1` en la API. Si añades Cloudflare delante, revisa el número de
  proxies o todos los clientes compartirán IP.

## 4. PostgreSQL (local en la VM)

```bash
# Con DATABASE_URL en el entorno, nunca en el historial.
psql "$DATABASE_URL" -c 'select 1;'
cd /srv/withyouly/backend
npx prisma migrate status
```

Producción usa PostgreSQL local (`127.0.0.1:5432/withyouly`). Comprueba
`systemctl status postgresql`, `pg_isready` y revisa `postgresql.conf`/`pg_hba.conf`.

- Las migraciones se ejecutan en la fase de release con `npx prisma migrate
  deploy`; el despliegue actual ya lo hace tras un `pg_dump` previo.
- No ejecutes `prisma migrate deploy` ni `seed` contra producción desde un
  portátil con el `.env` de desarrollo (ese `.env` apunta a una base Neon).
- Si en el futuro se migra a Neon, usa una URL directa sin `-pooler` para
  migrar, `?pgbouncer=true&connection_limit=3&sslmode=require` para la app y
  confirma la ventana de PITR antes de confiar en sus copias.

## 5. Redis (opcional)

```bash
redis-cli -u "$REDIS_URL" ping     # esperado: PONG
```

Sin `REDIS_URL`, el rate limiting, los bloqueos de login y las cuotas viven en
memoria del proceso: se reinician en cada despliegue y no se comparten entre
instancias. Con Redis, el throttler no tiene fallback actualmente: si Redis cae,
las peticiones pueden colgarse o devolver 500. Añadir timeout, fallback a
memoria y un healthcheck es una corrección pendiente.

## 6. Despliegue

Nunca desde este repositorio de auditoría. En la VM, con ventana y backup previo:

```bash
cd /srv/withyouly/backend
npm ci
npm run build
npm test
npm run lint

# Release de base de datos con la URL directa. Mientras el schema no tenga
# directUrl, se pasa la URL directa como DATABASE_URL solo para este comando.
DATABASE_URL="$DIRECT_DATABASE_URL" npx prisma migrate deploy

cd /srv/withyouly/frontend
npm ci
NEXT_PUBLIC_API_URL=https://api.withyouly.com npm run build
```

Después: publicar el nuevo `.next` (o cambiar el enlace `.next-live`),
`systemctl restart withyouly-api withyouly-web`, y ejecutar los smoke tests de
la sección 9. Rollback: volver al release anterior y restaurar el enlace o la
carpeta; si hubo migración incompatible, restaurar la BD desde el dump/PITR.

`npm run start:prod` ejecuta `prisma migrate deploy && node prisma/seed.js &&
node dist/main`. Es idempotente, pero acopla el arranque a la BD y a las
migraciones; para producción es preferible migrar/sembrar en el release y
arrancar solo `node dist/main.js`.

## 7. Copias de seguridad

El script `scripts/backup.sh` genera:

- `withyouly-db-<UTC>.dump`: `pg_dump` en formato custom.
- `withyouly-media-<UTC>.tar.gz`: tar de `/srv/withyouly/media`.

Uso recomendado:

```bash
sudo install -d -m 700 /var/backups/withyouly
sudo install -m 600 /dev/null /etc/withyouly/backup.env
sudo chmod 700 /srv/withyouly/scripts/backup.sh
# Edita backup.env con DATABASE_URL, MEDIA_DIR, BACKUP_DIR, RETENTION_DAYS.
# Usa comillas simples para valores con &, ?, # o espacios.
# Carga el archivo en el entorno; no pases la URL como argumento (visible en ps).
sudo bash -c 'set -a; . /etc/withyouly/backup.env; set +a; exec /srv/withyouly/scripts/backup.sh'
```

Cron sugerido (03:15 UTC, baja actividad):

```cron
15 3 * * * root set -a; . /etc/withyouly/backup.env; set +a; /srv/withyouly/scripts/backup.sh >> /var/log/withyouly-backup.log 2>&1
```

- Retención por defecto: 14 días (`RETENTION_DAYS`). Ajusta según espacio y
  política; no bajes de 7.
- Copia fuera de la VM (rclone/restic/S3 con cifrado). Una copia en el mismo
  disco no protege de un borrado o de un disco lleno.
- Verifica cada copia: `pg_restore --list archivo.dump` y
  `tar -tzf archivo.tar.gz | head`.
- Prueba de restauración trimestral en una base/rama nueva.

Restauración de base de datos (primero en una BD nueva; `--clean` borra objetos).
Usa una URL directa (sin `-pooler`) para restaurar:

```bash
pg_restore --clean --if-exists --no-owner --no-privileges \
  -d "$DIRECT_DATABASE_URL" withyouly-db-<UTC>.dump
```

Restauración de medios (con la API parada o en mantenimiento):

```bash
sudo systemctl stop withyouly-api
sudo tar -xzf withyouly-media-<UTC>.tar.gz -C /srv/withyouly
sudo chown -R withyouly:withyouly /srv/withyouly/media
sudo systemctl start withyouly-api
```

### Ensayo de restauración automatizado

`scripts/restore-test.sh` crea una base temporal en el mismo PostgreSQL,
restaura el dump y comprueba tablas y conteos (`users`, `stories`, `sessions`).
No se conecta a la base real: usa la base de mantenimiento (`ADMIN_DB`,
`postgres` por defecto) y borra la temporal al terminar.

```bash
# En la VM (o contra una copia aislada), nunca en local apuntando a producción.
sudo chmod 700 /srv/withyouly/app/scripts/restore-test.sh
sudo bash -c 'set -a; . /etc/withyouly/backup.env; set +a; \
  BACKUP_FILE=/var/backups/withyouly/withyouly-db-<UTC>.dump \
  MEDIA_BACKUP=/var/backups/withyouly/withyouly-media-<UTC>.tar.gz \
  /srv/withyouly/app/scripts/restore-test.sh'
```

**Último ensayo (2 de diciembre de 2026):** dump `pre-deploy-20261202-030829.dump`
y medios `media-20261201-063146.tar.gz`; restauración correcta con
`users=27`, `stories=25`, `sessions=120`. Base temporal eliminada al terminar.

- Requiere permiso `CREATEDB` y un dump sin `-C` (el script rechaza
  `CREATE DATABASE` y dumps que no sean formato custom).
- `RESTORE_DB` por defecto `withyouly_restore_test_<UTC>`; no puede coincidir
  con la base real. `KEEP_DB=1` conserva la base para inspeccionarla.
- Con Neon usa `DIRECT_DATABASE_URL` (sin `-pooler`). El script nunca imprime la
  cadena de conexión ni contraseñas.
- Falla con código distinto de 0 si el dump, la restauración, las tablas o los
  conteos no son válidos (`users` no puede quedar vacío).
- **Advertencia:** ejecútalo en la VM o contra una copia/rama, no desde tu
  equipo contra producción. Crea y elimina una base en el mismo servidor.

## 8. Logs y disco

- **journald:** limita el uso y la retención en `/etc/systemd/journald.conf`
  (`SystemMaxUse=2G`, `MaxRetentionSec=30day`), luego
  `systemctl restart systemd-journald`. Comprueba con
  `journalctl --disk-usage`.
- **nginx:** `/etc/logrotate.d/nginx` con `daily`, `rotate 14`, `compress`,
  `missingok`, `notifempty`. No registres `$args` de `/media` (firma bearer).
- **App:** los logs de Nest van a journal; no hay rotación propia ni logging de
  peticiones. `api.log` del repositorio es local y no es producción.
- **Disco:**

```bash
df -h / /srv
du -sh /srv/withyouly/media
find /srv/withyouly/media -type f -size +50M -printf '%s %p\n' | sort -nr | head
```

Alerta a partir del 80 % y actuación al 90 %. La cuota de biblioteca es de
100 MB por usuario, pero no hay tope global ni limpieza de `media/` huérfanos:
el disco puede llenarse. No borres medios sin backup y sin comprobar
referencias en `media_assets`.

## 9. Health y smoke tests

```bash
curl -fsS https://api.withyouly.com/health                    # 200 {"status":"ok","db":"ok"}
curl -fsS -o /dev/null -w '%{http_code}\n' https://withyouly.com/login
curl -sS -o /dev/null -w '%{http_code}\n' -X POST https://api.withyouly.com/auth/refresh   # 401 sin cookie
curl -sS -o /dev/null -w '%{http_code}\n' https://api.withyouly.com/media/media/x/y.webp     # 403 sin firma
sudo systemctl is-active withyouly-api withyouly-web nginx
sudo nginx -t
```

`/health` comprueba la base de datos con `SELECT 1` y devuelve 503 si no
responde. No expone configuración ni secretos. Redis y el directorio de medios
se comprueban con `redis-cli ping` y `test -r "$MEDIA_LOCAL_DIR"`.

## 10. Incidentes frecuentes

| Síntoma | Primera comprobación |
|---|---|
| 502/504 en web o API | `systemctl status`, `journalctl -u ...`, `ss -ltnp`, `nginx -T` |
| 413 al subir audio | `client_max_body_size` en nginx; tamaño real; CORS del 413 |
| 401 en cascada / refresh falla | cookie `__Secure-wy_refresh`, `SameSite=None`, `Secure`, CORS, `CsrfOriginGuard` |
| 429 inesperado | límite global/ruta, NAT compartido, Redis o memoria; `Retry-After` |
| Disco lleno | `df -h`, `du -sh /srv/withyouly/media`, logs de journal/nginx |
| Audio no reproducible en iOS | `command -v ffmpeg`, logs de transcodificación, MIME/extensión |
| Redis caído | `redis-cli ping`; considerar fallback y reinicio |
| Conexiones agotadas en Neon | `connection_limit`, `pgbouncer=true`, conexiones activas en el panel |
| Certificado próximo a caducar | `openssl s_client ... -dates`; renovación (certbot/Hostinger) |

## 11. Recomendaciones de endurecimiento

1. Comprimir JSON en nginx (`gzip_types application/json`) y activar HTTP/2.
2. `Access-Control-Max-Age` (p. ej. 86400) y exponer `Retry-After`/`X-RateLimit-*`.
3. Documentar y alinear `client_max_body_size` con el máximo de 10 MiB.
4. Evitar cabeceras duplicadas con `proxy_hide_header`.
5. `/health` real y monitorización de 5xx, 429, latencia, disco, TLS y backups.
6. Mover medios a S3/R2 + CDN, bucket privado y URLs presignadas; backup versionado.
7. Redactar `sig`/`exp` en logs y no registrar cuerpos con datos personales.
8. Revisar `TRUST_PROXY` si se añade CDN/proxy delante de nginx.
9. Mantener Node 20+ y ffmpeg en el `PATH` del servicio; fijar versiones.
10. No guardar `.env` ni dumps en el repositorio; cifrar copias fuera de la VM.
11. En hosts multiusuario evita pasar cadenas de conexión como argv (son
    visibles en `ps`): usa `~/.pgpass`/`PGSERVICE` para PostgreSQL y
    `REDISCLI_AUTH` para Redis.
12. **MFA obligatorio para staff:** `SUPERADMIN`, `ADMIN` y `MODERATOR` necesitan
    `mfaEnabled` en cualquier ruta de administración o moderación; el
    `SUPERADMIN` además exige step-up (`x-step-up`, 5 min) en mutaciones. Una
    cuenta staff sin MFA recibe `403 { code: 'MFA_ENROLL_REQUIRED' }`: revisa las
    cuentas staff antes de desplegar para no dejar el panel inaccesible.

## 12. Pendientes externos

- **S3/R2 + CDN** y política de bucket privado (hoy medios locales).
- **DNS/Hostinger:** DKIM, DMARC, CAA y SPF endurecido; ver `EMAIL_SECURITY.md`.
- **Legal:** política de privacidad, términos, retención, edad mínima, avisos de
  crisis y tratamiento de datos sensibles. Requiere revisión legal; no está
  cubierto por este runbook.
- **i18n:** revisión de textos es/en y correo transaccional.
- **Accesos:** confirmar titulares de VM, Neon, DNS, Hostinger, repositorio y
  monitorización antes de la entrega.
