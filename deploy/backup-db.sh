#!/usr/bin/env bash
#
# Logical backup of the CodeStrike MySQL database.
#
# Usage:
#   deploy/backup-db.sh --env-file <path> [--backup-dir <dir>] [--compose-file <path>]
#
# Required permissions and environment
# ------------------------------------
#   * The invoking user must be able to talk to the Docker daemon (root, or a
#     member of the `docker` group). The script uses `docker compose exec` against
#     the ALREADY RUNNING `db` container; it never builds, starts or recreates a
#     container. That is deliberate: a backup taken before a redeploy must come
#     from the database that is actually serving traffic right now, not from a
#     container that `up` would replace a moment later.
#   * Write permission on --backup-dir (default: <repo>/backups). Backups contain
#     password hashes and personal data, so the directory should be 0700 and the
#     script runs with `umask 077`.
#   * The `db` service image must contain `mysqldump` (mysql:8.4 does) and the
#     container must have MYSQL_ROOT_PASSWORD and MYSQL_DATABASE in its own
#     environment, which docker-compose.yml sets.
#   * Host tools: bash, date, grep, gzip, mkdir, mktemp, mv, tail, tr, rm.
#
# Credentials
# -----------
# The script never reads, prints or passes a password. It hands the selected
# environment file to `docker compose --env-file` so Compose resolves the same
# project it was started with, and the dump runs inside the container where
# mysqldump picks up MYSQL_PWD from that container's own environment. No `-p`
# ever appears on a command line, and nothing secret crosses the host process
# list or this script's output.
#
# Scope of the dump
# -----------------
# --single-transaction gives a consistent InnoDB snapshot without locking out
# writers, --quick streams rows instead of buffering them, and
# --set-gtid-purged=OFF keeps the dump restorable on a server that has GTIDs
# disabled. Stored routines and events are not dumped because the schema is
# created entirely by Alembic migrations and uses neither.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

ENV_FILE=""
BACKUP_DIR="${REPO_ROOT}/backups"
COMPOSE_FILE="${REPO_ROOT}/docker-compose.yml"
KEEP=7

usage() {
  cat <<'USAGE'
Usage: deploy/backup-db.sh --env-file <path> [options]

  --env-file <path>      Deployment environment file passed to
                         `docker compose --env-file`. Required: this script never
                         guesses which environment it is backing up.
  --backup-dir <dir>     Directory for the archives. Default: <repo>/backups
  --compose-file <path>  Compose file. Default: <repo>/docker-compose.yml
  -h, --help             Show this help.
USAGE
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --env-file)
      [ "$#" -ge 2 ] || { echo "error: --env-file needs a value" >&2; exit 2; }
      ENV_FILE="$2"
      shift 2
      ;;
    --backup-dir)
      [ "$#" -ge 2 ] || { echo "error: --backup-dir needs a value" >&2; exit 2; }
      BACKUP_DIR="$2"
      shift 2
      ;;
    --compose-file)
      [ "$#" -ge 2 ] || { echo "error: --compose-file needs a value" >&2; exit 2; }
      COMPOSE_FILE="$2"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "error: unknown argument '$1'" >&2
      usage >&2
      exit 2
      ;;
  esac
done

if [ -z "${ENV_FILE}" ]; then
  echo "error: --env-file is required" >&2
  usage >&2
  exit 2
fi
if [ ! -f "${ENV_FILE}" ]; then
  echo "error: environment file not found: ${ENV_FILE}" >&2
  exit 1
fi
if [ ! -f "${COMPOSE_FILE}" ]; then
  echo "error: compose file not found: ${COMPOSE_FILE}" >&2
  exit 1
fi

if docker compose version >/dev/null 2>&1; then
  COMPOSE=(docker compose)
elif command -v docker-compose >/dev/null 2>&1; then
  COMPOSE=(docker-compose)
else
  echo "error: neither 'docker compose' nor 'docker-compose' is available" >&2
  exit 1
fi

# `dc` is the only way this script talks to the deployment.
dc() {
  "${COMPOSE[@]}" --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" "$@"
}

# Fail before writing anything if the database container is not running: a
# missing container must be an error, never an empty archive.
if ! dc exec -T db sh -c 'exit 0' >/dev/null 2>&1; then
  echo "error: the 'db' service is not running under this compose project" >&2
  echo "       (compose file: ${COMPOSE_FILE}, env file: ${ENV_FILE})" >&2
  exit 1
fi

DB_NAME="$(dc exec -T db sh -c 'printf %s "$MYSQL_DATABASE"' 2>/dev/null | tr -d '\r\n')"
if [ -z "${DB_NAME}" ]; then
  DB_NAME="codestrike"
fi

# Backups hold password hashes and personal data; keep them owner-only.
umask 077
mkdir -p "${BACKUP_DIR}"

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
PREFIX="${DB_NAME}"
FINAL="${BACKUP_DIR}/${PREFIX}-${STAMP}.sql.gz"
# The temporary file is created inside BACKUP_DIR so the final `mv` is a rename
# on one filesystem, which is atomic: a reader never sees a half-written archive
# under the final name.
TMP="$(mktemp "${BACKUP_DIR}/.${PREFIX}-${STAMP}.sql.gz.XXXXXX")"
trap 'rm -f -- "${TMP}"' EXIT

echo "Backing up database '${DB_NAME}' to ${FINAL}"

# The password is exported only inside the container, from that container's own
# environment, and never appears on the host command line.
set +e
dc exec -T db sh -c '
  export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"
  exec mysqldump \
    --host=127.0.0.1 \
    --user=root \
    --single-transaction \
    --quick \
    --set-gtid-purged=OFF \
    "$MYSQL_DATABASE"
' | gzip -c > "${TMP}"
PIPE_STATUS=("${PIPESTATUS[@]}")
set -e

DUMP_STATUS="${PIPE_STATUS[0]:-1}"
GZIP_STATUS="${PIPE_STATUS[1]:-1}"

if [ "${DUMP_STATUS}" -ne 0 ]; then
  echo "error: mysqldump failed with status ${DUMP_STATUS}; nothing was kept" >&2
  exit 1
fi
if [ "${GZIP_STATUS}" -ne 0 ]; then
  echo "error: gzip failed with status ${GZIP_STATUS}; nothing was kept" >&2
  exit 1
fi

# Verification. A truncated pipeline must never be promoted to a backup.
if [ ! -s "${TMP}" ]; then
  echo "error: the archive is empty; nothing was kept" >&2
  exit 1
fi
if ! gzip -t "${TMP}"; then
  echo "error: the archive failed its gzip integrity check; nothing was kept" >&2
  exit 1
fi
# mysqldump writes this marker only after the whole dump succeeded, so it is the
# end-to-end proof that the stream was complete rather than cut short.
if ! gzip -dc "${TMP}" | tail -n 20 | grep -q -- '-- Dump completed'; then
  echo "error: the dump is missing its completion marker; nothing was kept" >&2
  exit 1
fi

mv -f -- "${TMP}" "${FINAL}"
trap - EXIT

echo "Backup written: ${FINAL}"

# Match the database prefix and the exact UTC timestamp shape. Bash expands the
# glob in chronological order, and the array preserves each complete filename.
shopt -s nullglob
DIGIT='[0-9]'
ARCHIVES=( "${BACKUP_DIR}"/"${PREFIX}"-${DIGIT}${DIGIT}${DIGIT}${DIGIT}${DIGIT}${DIGIT}${DIGIT}${DIGIT}T${DIGIT}${DIGIT}${DIGIT}${DIGIT}${DIGIT}${DIGIT}Z.sql.gz )
PRUNE=$((${#ARCHIVES[@]} - KEEP))
if (( PRUNE > 0 )); then
  echo "Pruning backups older than the latest ${KEEP}:"
  for old in "${ARCHIVES[@]:0:PRUNE}"; do
    echo "  removing ${old}"
    rm -f -- "${old}"
  done
fi

echo "Done."
