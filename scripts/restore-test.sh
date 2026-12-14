#!/usr/bin/env bash
#
# restore-test.sh — ensayo de restauración de Withyouly en una base temporal.
#
# Crea una base desechable en el mismo PostgreSQL, restaura un dump custom de
# pg_dump y comprueba tablas y conteos básicos. No se conecta a la base de
# producción: el alta, el restore y el borrado usan la base de mantenimiento
# (ADMIN_DB) y la base temporal. Nunca imprime la cadena de conexión.
#
# Uso:
#   BACKUP_FILE=/var/backups/withyouly/withyouly-db-<UTC>.dump \
#     DIRECT_DATABASE_URL='postgresql://.../withyouly' ./scripts/restore-test.sh
#
# Variables:
#   BACKUP_FILE         Obligatoria. Dump en formato custom de pg_dump (sin -C).
#   DIRECT_DATABASE_URL / DATABASE_URL
#                       Conexión al PostgreSQL real. Solo se usan host,
#                       credenciales y nombre de base; nunca se imprime.
#                       Sin URL se usa la conexión local: postgresql:///postgres.
#   RESTORE_DB          Base temporal. Por defecto
#                       withyouly_restore_test_<UTC>.
#   KEEP_DB=1           No borra la base temporal al terminar (para depurar).
#   MEDIA_BACKUP        Tar.gz de medios opcional; se lista con tar -tzf.
#   MEDIA_LIST_LIMIT    Entradas de medios a mostrar. Por defecto 20.
#   ADMIN_DB            Base de mantenimiento. Por defecto postgres.
#   PSQL, PG_RESTORE, TAR  Binarios. Por defecto psql, pg_restore, tar.
#
# Seguridad:
# - No hace DROP previo: si RESTORE_DB ya existe, CREATE DATABASE falla y el
#   script aborta sin borrar nada.
# - Rechaza RESTORE_DB igual a la base real o a una base del sistema.
# - Rechaza dumps generados con -C (CREATE DATABASE) para no conectarse a otra
#   base durante el ensayo.
# - No uses `set -x` ni pases secretos como argumentos (son visibles en `ps`).
#   La contraseña de la URL se exporta solo como PGPASSWORD para libpq.
#
# Ejemplo en la VM:
#   sudo bash -c 'set -a; . /etc/withyouly/backup.env; set +a; \
#     BACKUP_FILE=/var/backups/withyouly/withyouly-db-<UTC>.dump \
#     MEDIA_BACKUP=/var/backups/withyouly/withyouly-media-<UTC>.tar.gz \
#     /srv/withyouly/scripts/restore-test.sh'
#
set -Eeuo pipefail

umask 077

BACKUP_FILE="${BACKUP_FILE:-}"
RESTORE_DB="${RESTORE_DB:-withyouly_restore_test_$(date -u +%Y%m%dT%H%M%SZ)}"
KEEP_DB="${KEEP_DB:-0}"
MEDIA_BACKUP="${MEDIA_BACKUP:-}"
MEDIA_LIST_LIMIT="${MEDIA_LIST_LIMIT:-20}"
ADMIN_DB="${ADMIN_DB:-postgres}"
PSQL="${PSQL:-psql}"
PG_RESTORE="${PG_RESTORE:-pg_restore}"
TAR="${TAR:-tar}"
PGCONNECT_TIMEOUT="${PGCONNECT_TIMEOUT:-15}"
export PGCONNECT_TIMEOUT
export PGAPPNAME="${PGAPPNAME:-withyouly-restore-test}"

log() {
  printf '[%s] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"
}

die() {
  log "ERROR: $*" >&2
  exit 1
}

usage() {
  cat >&2 <<'EOF'
Uso: BACKUP_FILE=/ruta/withyouly-db-<UTC>.dump [DIRECT_DATABASE_URL=postgresql://.../withyouly] \
     ./scripts/restore-test.sh

  BACKUP_FILE        Dump custom de pg_dump (obligatorio, sin -C).
  DATABASE_URL       Conexión real (o DIRECT_DATABASE_URL si usas pooler).
  RESTORE_DB         Nombre de la base temporal (por defecto withyouly_restore_test_<UTC>).
  KEEP_DB=1          Conserva la base temporal al terminar.
  MEDIA_BACKUP       Tar.gz de medios opcional para listar con tar -tzf.
EOF
}

is_uint() {
  case "$1" in
    ''|*[!0-9]*) return 1 ;;
    *) return 0 ;;
  esac
}

is_identifier() {
  case "$1" in
    ''|[0-9]*|*[!A-Za-z0-9_]*) return 1 ;;
    *) return 0 ;;
  esac
}

url_with_db() {
  local url="$1" dbname="$2" base query
  base="${url%%\?*}"
  if [ "$base" = "$url" ]; then
    query=""
  else
    query="?${url#*\?}"
  fi
  printf '%s/%s%s\n' "${base%/*}" "$dbname" "$query"
}

dbname_from_url() {
  local base="${1%%\?*}"
  printf '%s\n' "${base##*/}"
}

validate_source_url() {
  local url="$1" rest db
  case "$url" in
    postgres://*|postgresql://*) ;;
    *) die 'La URL de conexión debe empezar por postgres:// o postgresql:// (no se imprime por seguridad).' ;;
  esac
  rest="${url#*://}"
  case "$rest" in
    */*) ;;
    *) die 'La URL de conexión debe incluir /basedatos (no se imprime por seguridad).' ;;
  esac
  db="$(dbname_from_url "$url")"
  [ -n "$db" ] || die 'No se pudo leer el nombre de la base de la URL de conexión.'
}

decode_uri_component() {
  local value="$1"
  if command -v node >/dev/null 2>&1; then
    printf '%s' "$value" | node -e \
      'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{try{process.stdout.write(decodeURIComponent(d))}catch{process.exit(1)}})'
  else
    printf '%s' "$value"
  fi
}

# Separa la contraseña de la URL para no pasarla nunca en argv (visible en ps).
# Deja PARSE_URL (sin contraseña) y PARSE_PASSWORD (vacía si no había).
parse_connection_url() {
  local raw="$1" scheme rest authority userinfo hostpart tail user pass
  PARSE_URL="$raw"
  PARSE_PASSWORD=""
  case "$raw" in
    postgres://*|postgresql://*) ;;
    *) return 0 ;;
  esac
  scheme="${raw%%://*}"
  rest="${raw#*://}"
  authority="${rest%%/*}"
  tail="${rest#"$authority"}"
  if [[ "$authority" != *@* ]]; then
    return 0
  fi
  userinfo="${authority%%@*}"
  hostpart="${authority#*@}${tail}"
  case "$userinfo" in
    *:*)
      user="${userinfo%%:*}"
      pass="${userinfo#*:}"
      PARSE_PASSWORD="$(decode_uri_component "$pass")" || die 'No se pudo interpretar la contraseña de la URL de conexión.'
      if [ -n "$user" ]; then
        PARSE_URL="${scheme}://${user}@${hostpart}"
      else
        PARSE_URL="${scheme}://${hostpart}"
      fi
      ;;
  esac
}

drop_database() {
  "$PSQL" "$ADMIN_URL" -X -v ON_ERROR_STOP=1 -q \
    -c "DROP DATABASE IF EXISTS \"${RESTORE_DB}\"" >/dev/null 2>&1
}

cleanup() {
  local status=$?
  set +e
  if [ "${DB_CREATED:-0}" = "1" ] && [ "${KEEP_DB:-0}" != "1" ]; then
    if drop_database; then
      log "Base temporal ${RESTORE_DB} eliminada."
    else
      log "ERROR: no se pudo eliminar la base temporal ${RESTORE_DB}; bórrala a mano." >&2
      [ "$status" -eq 0 ] && status=1
    fi
  fi
  if [ -n "${TMP_DIR:-}" ] && [ -d "${TMP_DIR:-}" ]; then
    rm -rf "$TMP_DIR"
  fi
  exit "$status"
}

# --- Argumentos -------------------------------------------------------------

case "${1:-}" in
  -h|--help) usage; exit 0 ;;
  '') ;;
  *) usage; die "Argumento no reconocido: $1" ;;
esac

[ -n "$BACKUP_FILE" ] || { usage; die 'BACKUP_FILE es obligatoria.'; }
[ -f "$BACKUP_FILE" ] && [ -r "$BACKUP_FILE" ] || die "BACKUP_FILE no existe o no es legible: ${BACKUP_FILE}"
[ -s "$BACKUP_FILE" ] || die "BACKUP_FILE está vacío: ${BACKUP_FILE}"

case "$KEEP_DB" in
  0|1) ;;
  *) die 'KEEP_DB solo admite 0 o 1.' ;;
esac

is_uint "$MEDIA_LIST_LIMIT" && [ "$MEDIA_LIST_LIMIT" -ge 1 ] || die 'MEDIA_LIST_LIMIT debe ser un entero >= 1.'

is_identifier "$ADMIN_DB" || die "ADMIN_DB no es un nombre de base válido: ${ADMIN_DB}"
is_identifier "$RESTORE_DB" || die "RESTORE_DB no es un nombre de base válido: ${RESTORE_DB}"
[ "${#RESTORE_DB}" -le 63 ] || die 'RESTORE_DB supera los 63 caracteres de PostgreSQL.'

command -v "$PSQL" >/dev/null 2>&1 || die "No se encontró '$PSQL'."
command -v "$PG_RESTORE" >/dev/null 2>&1 || die "No se encontró '$PG_RESTORE'."
command -v mktemp >/dev/null 2>&1 || die "No se encontró 'mktemp'."
if [ -n "$MEDIA_BACKUP" ]; then
  command -v "$TAR" >/dev/null 2>&1 || die "No se encontró '$TAR'."
fi

SOURCE_URL="${DIRECT_DATABASE_URL:-${DATABASE_URL:-}}"
REAL_DB_NAME=""
if [ -n "$SOURCE_URL" ]; then
  validate_source_url "$SOURCE_URL"
  REAL_DB_NAME="$(dbname_from_url "$SOURCE_URL")"
  parse_connection_url "$SOURCE_URL"
  SOURCE_URL="$PARSE_URL"
  if [ -n "$PARSE_PASSWORD" ]; then
    # Variable de entorno para libpq: nunca se pasa la contraseña en argv.
    export PGPASSWORD="$PARSE_PASSWORD"
  fi
  ADMIN_URL="$(url_with_db "$SOURCE_URL" "$ADMIN_DB")"
  case "$SOURCE_URL" in
    *-pooler*)
      log 'AVISO: la conexión parece usar un pooler; para CREATE DATABASE usa DIRECT_DATABASE_URL (sin -pooler).'
      ;;
  esac
else
  REAL_DB_NAME="${PGDATABASE:-}"
  ADMIN_URL="postgresql:///${ADMIN_DB}"
fi
RESTORE_URL="$(url_with_db "$ADMIN_URL" "$RESTORE_DB")"

# La base temporal no puede ser la real ni una base del sistema.
LOWER_RESTORE="${RESTORE_DB,,}"
if [ "$LOWER_RESTORE" = "${ADMIN_DB,,}" ]; then
  die "RESTORE_DB coincide con la base de mantenimiento (${ADMIN_DB}); elige otro nombre."
fi
if [ -n "$REAL_DB_NAME" ]; then
  LOWER_REAL="${REAL_DB_NAME,,}"
  if [ "$LOWER_RESTORE" = "$LOWER_REAL" ]; then
    die "RESTORE_DB coincide con la base real (${REAL_DB_NAME}). Elige otro nombre."
  fi
  if [ "${ADMIN_DB,,}" = "$LOWER_REAL" ]; then
    die "ADMIN_DB coincide con la base real (${REAL_DB_NAME}); usa una base de mantenimiento (p. ej. postgres)."
  fi
fi
case "$LOWER_RESTORE" in
  postgres|template0|template1) die "RESTORE_DB='${RESTORE_DB}' es una base del sistema; elige otro nombre." ;;
esac

TMP_DIR="$(mktemp -d)"
DB_CREATED=0
trap cleanup EXIT

log "Inicio del ensayo de restauración."
log "Backup: ${BACKUP_FILE}"
log "Base temporal: ${RESTORE_DB} (se elimina al terminar salvo KEEP_DB=1)."

# --- Validación del dump ----------------------------------------------------

TOC_FILE="${TMP_DIR}/toc.txt"
if ! "$PG_RESTORE" --list "$BACKUP_FILE" >"$TOC_FILE" 2>"${TMP_DIR}/toc.err"; then
  sed -n '1,5p' "${TMP_DIR}/toc.err" >&2 || true
  die "BACKUP_FILE no es un dump válido en formato custom de pg_dump: ${BACKUP_FILE}"
fi
TOC_ENTRIES="$(wc -l <"$TOC_FILE" | tr -d '[:space:]')"
[ "$TOC_ENTRIES" -gt 0 ] || die 'El dump no contiene entradas (TOC vacío).'
if grep -Eq ';[[:space:]]+[0-9]+[[:space:]]+[0-9]+[[:space:]]+DATABASE[[:space:]]' "$TOC_FILE"; then
  die 'El dump incluye CREATE DATABASE (-C) y podría conectar con otra base. Genera el dump sin -C.'
fi
log "Dump válido: ${TOC_ENTRIES} entradas TOC."

# --- Medios (opcional) ------------------------------------------------------

if [ -n "$MEDIA_BACKUP" ]; then
  [ -f "$MEDIA_BACKUP" ] && [ -r "$MEDIA_BACKUP" ] || die "MEDIA_BACKUP no existe o no es legible: ${MEDIA_BACKUP}"
  [ -s "$MEDIA_BACKUP" ] || die "MEDIA_BACKUP está vacío: ${MEDIA_BACKUP}"
  MEDIA_LIST="${TMP_DIR}/media.list"
  if ! "$TAR" -tzf "$MEDIA_BACKUP" >"$MEDIA_LIST" 2>"${TMP_DIR}/media.err"; then
    sed -n '1,5p' "${TMP_DIR}/media.err" >&2 || true
    die "MEDIA_BACKUP no se pudo leer como tar.gz: ${MEDIA_BACKUP}"
  fi
  MEDIA_ENTRIES="$(wc -l <"$MEDIA_LIST" | tr -d '[:space:]')"
  [ "$MEDIA_ENTRIES" -gt 0 ] || die 'MEDIA_BACKUP no contiene entradas.'
  log "Medios: ${MEDIA_ENTRIES} entradas en ${MEDIA_BACKUP} (mostrando ${MEDIA_LIST_LIMIT})."
  sed -n "1,${MEDIA_LIST_LIMIT}p" "$MEDIA_LIST"
  if [ "$MEDIA_ENTRIES" -gt "$MEDIA_LIST_LIMIT" ]; then
    log "... (${MEDIA_ENTRIES} entradas en total)"
  fi
fi

# --- Conexión, alta y restauración -----------------------------------------

if ! "$PSQL" "$ADMIN_URL" -X -v ON_ERROR_STOP=1 -Atqc 'SELECT 1' >/dev/null 2>&1; then
  die 'No se pudo conectar con PostgreSQL (revisa DATABASE_URL/DIRECT_DATABASE_URL, ADMIN_DB y permisos).'
fi
log "Conexión de mantenimiento verificada (base ${ADMIN_DB})."

log "Creando base temporal ${RESTORE_DB}..."
if ! "$PSQL" "$ADMIN_URL" -X -v ON_ERROR_STOP=1 -q \
    -c "CREATE DATABASE \"${RESTORE_DB}\"" 2>"${TMP_DIR}/create.err"; then
  sed -n '1,5p' "${TMP_DIR}/create.err" >&2 || true
  die "No se pudo crear la base temporal ${RESTORE_DB}. Si ya existe, elige otro RESTORE_DB; no se ha borrado nada."
fi
DB_CREATED=1

log "Restaurando el dump en ${RESTORE_DB} (--no-owner --no-privileges)..."
if ! "$PG_RESTORE" \
    --no-owner \
    --no-privileges \
    --no-tablespaces \
    --exit-on-error \
    -d "$RESTORE_URL" \
    "$BACKUP_FILE"; then
  die "pg_restore falló. Usa KEEP_DB=1 si necesitas inspeccionar la base temporal."
fi

# --- Comprobaciones ---------------------------------------------------------

check_query() {
  "$PSQL" "$RESTORE_URL" -X -v ON_ERROR_STOP=1 -Atq -c "$1"
}

MISSING_TABLES=""
for table in users stories sessions; do
  present="$(check_query "SELECT to_regclass('public.${table}') IS NOT NULL")"
  case "$present" in
    t) ;;
    *) MISSING_TABLES="${MISSING_TABLES} ${table}" ;;
  esac
done
if [ -n "$MISSING_TABLES" ]; then
  die "Faltan tablas tras la restauración:${MISSING_TABLES}"
fi

USERS_COUNT="$(check_query 'SELECT count(*) FROM public.users')"
STORIES_COUNT="$(check_query 'SELECT count(*) FROM public.stories')"
SESSIONS_COUNT="$(check_query 'SELECT count(*) FROM public.sessions')"

for value in "$USERS_COUNT" "$STORIES_COUNT" "$SESSIONS_COUNT"; do
  is_uint "$value" || die "Conteo inesperado tras la restauración: '${value}'."
done

log "Conteos: users=${USERS_COUNT} stories=${STORIES_COUNT} sessions=${SESSIONS_COUNT}"
if [ "$USERS_COUNT" -eq 0 ]; then
  die 'La base restaurada no tiene usuarios: la copia podría estar vacía o incompleta.'
fi

# --- Cierre -----------------------------------------------------------------

if [ "$KEEP_DB" = "1" ]; then
  log "KEEP_DB=1: se conserva la base temporal ${RESTORE_DB}. Bórrala a mano cuando termines."
else
  log "Eliminando base temporal ${RESTORE_DB}..."
  if ! drop_database; then
    die "No se pudo eliminar la base temporal ${RESTORE_DB}; bórrala a mano."
  fi
  DB_CREATED=0
fi

log 'Ensayo de restauración completado.'
