#!/usr/bin/env bash
#
# backup.sh — copia de PostgreSQL + medios de Withyouly con retención.
#
# No imprime secretos. La URL de la base de datos se pasa por entorno y nunca
# se escribe en la salida ni en el historial de shell.
#
# Uso mínimo:
#   DATABASE_URL='postgresql://...' MEDIA_DIR=/srv/withyouly/media \
#     ./scripts/backup.sh
#
# Variables:
#   DATABASE_URL      Obligatoria salvo SKIP_DB=1. Cadena de conexión de pg_dump.
#   MEDIA_DIR         Directorio de medios. Por defecto /srv/withyouly/media.
#   BACKUP_DIR        Destino. Por defecto /var/backups/withyouly.
#   RETENTION_DAYS    Días a conservar. Por defecto 14. Entero >= 1.
#   BACKUP_PREFIX     Prefijo de archivos. Por defecto withyouly.
#   PG_DUMP           Binario de pg_dump. Por defecto pg_dump.
#   TAR               Binario de tar. Por defecto tar.
#   SKIP_DB=1         No volcar la base de datos.
#   SKIP_MEDIA=1      No empaquetar medios.
#   LOCK_FILE         Cerrojo. Por defecto /tmp/<prefijo>-backup.lock.
#
# Ejemplo de cron (03:15 UTC):
#   15 3 * * * root set -a; . /etc/withyouly/backup.env; set +a; \
#     /srv/withyouly/scripts/backup.sh >> /var/log/withyouly-backup.log 2>&1
#
# Notas:
# - Ejecuta en baja actividad: tar puede avisar si un archivo cambia mientras
#   se lee. No uses `set -x` en producción.
# - Para PostgreSQL remoto usa ~/.pgpass o PGPASSWORD en el entorno del cron;
#   nunca pases la contraseña como argumento.
# - Copia los archivos fuera de la VM (rclone/restic/S3 cifrado). Esta copia
#   local no protege de un borrado del disco ni de un disco lleno.
# - Prueba la restauración: `pg_restore --list` y `tar -tzf`.
#
set -Eeuo pipefail

umask 077

BACKUP_DIR="${BACKUP_DIR:-/var/backups/withyouly}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
BACKUP_PREFIX="${BACKUP_PREFIX:-withyouly}"
MEDIA_DIR="${MEDIA_DIR:-/srv/withyouly/media}"
PG_DUMP="${PG_DUMP:-pg_dump}"
TAR="${TAR:-tar}"
LOCK_FILE="${LOCK_FILE:-/tmp/${BACKUP_PREFIX}-backup.lock}"

log() {
  printf '[%s] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"
}

die() {
  log "ERROR: $*" >&2
  exit 1
}

case "$RETENTION_DAYS" in
  ''|*[!0-9]*) die "RETENTION_DAYS debe ser un entero >= 1." ;;
esac
[ "$RETENTION_DAYS" -ge 1 ] || die "RETENTION_DAYS debe ser >= 1."

case "$BACKUP_PREFIX" in
  ''|*[!A-Za-z0-9._-]*) die "BACKUP_PREFIX solo admite letras, números, punto, guion y guion bajo." ;;
esac

if [ "${SKIP_DB:-0}" = "1" ] && [ "${SKIP_MEDIA:-0}" = "1" ]; then
  die "SKIP_DB=1 y SKIP_MEDIA=1: no hay nada que copiar."
fi

if [ "${SKIP_DB:-0}" != "1" ]; then
  command -v "$PG_DUMP" >/dev/null 2>&1 || die "No se encontró '$PG_DUMP'."
fi
if [ "${SKIP_MEDIA:-0}" != "1" ]; then
  command -v "$TAR" >/dev/null 2>&1 || die "No se encontró '$TAR'."
  command -v gzip >/dev/null 2>&1 || die "No se encontró 'gzip'."
fi
command -v find >/dev/null 2>&1 || die "No se encontró 'find'."

if [ "${SKIP_DB:-0}" != "1" ] && [ -z "${DATABASE_URL:-}" ]; then
  die "DATABASE_URL no está definida (o usa SKIP_DB=1)."
fi

if [ "${SKIP_MEDIA:-0}" != "1" ]; then
  [ -d "$MEDIA_DIR" ] || die "MEDIA_DIR no existe: $MEDIA_DIR"
fi

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

# Evita dos ejecuciones solapadas. Si flock no existe, seguimos sin cerrojo.
exec 9>"$LOCK_FILE" || die "No se pudo abrir el cerrojo $LOCK_FILE."
if command -v flock >/dev/null 2>&1; then
  flock -n 9 || die "Ya hay otra copia en curso ($LOCK_FILE)."
fi

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DB_FILE="$BACKUP_DIR/${BACKUP_PREFIX}-db-${STAMP}.dump"
MEDIA_FILE="$BACKUP_DIR/${BACKUP_PREFIX}-media-${STAMP}.tar.gz"

log "Inicio de copia ${BACKUP_PREFIX} (retención ${RETENTION_DAYS} días)."

if [ "${SKIP_DB:-0}" != "1" ]; then
  log "Volcando PostgreSQL..."
  if ! PGCONNECT_TIMEOUT="${PGCONNECT_TIMEOUT:-15}" "$PG_DUMP" \
      --format=custom \
      -Z 9 \
      --no-owner \
      --no-privileges \
      --file="$DB_FILE" \
      "$DATABASE_URL"; then
    rm -f "$DB_FILE"
    die "pg_dump falló. No se conserva un dump parcial."
  fi
  [ -s "$DB_FILE" ] || { rm -f "$DB_FILE"; die "El dump de PostgreSQL quedó vacío."; }
  log "DB: $DB_FILE ($(du -h "$DB_FILE" | cut -f1))"
fi

if [ "${SKIP_MEDIA:-0}" != "1" ]; then
  log "Empaquetando medios de $MEDIA_DIR..."
  if ! "$TAR" -czf "$MEDIA_FILE" \
      -C "$(dirname "$MEDIA_DIR")" \
      "$(basename "$MEDIA_DIR")"; then
    rm -f "$MEDIA_FILE"
    die "tar falló. No se conserva un archivo parcial."
  fi
  [ -s "$MEDIA_FILE" ] || { rm -f "$MEDIA_FILE"; die "El tar de medios quedó vacío."; }
  log "Medios: $MEDIA_FILE ($(du -h "$MEDIA_FILE" | cut -f1))"
fi

log "Aplicando retención de ${RETENTION_DAYS} días..."
find "$BACKUP_DIR" -maxdepth 1 -type f \
  \( -name "${BACKUP_PREFIX}-db-*.dump" -o -name "${BACKUP_PREFIX}-media-*.tar.gz" \) \
  -mtime +"$RETENTION_DAYS" -print -delete

log "Copia completada."
