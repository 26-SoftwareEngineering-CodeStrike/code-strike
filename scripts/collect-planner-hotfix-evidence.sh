#!/usr/bin/env bash
# Collects the evidence of the Planner production hotfix (issue #19).
#
# Every check records the command, the branch, the SHA, the UTC execution
# time, the raw output and the real exit code. When a check cannot run, the
# log records that as a failure; nothing is reported as passed that did not
# run.
#
# The checks that need a running backend expect it on
# CODE_STRIKE_API_BASE_URL, and the check that measures the live deployment
# expects CODE_STRIKE_PRODUCTION_TOKEN.
set -u

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
EVIDENCE="$ROOT/docs/evidence/assignment5-alpha/planner-production-hotfix"
RESULTS="$EVIDENCE/logs"
SHOTS="$EVIDENCE/screenshots"
BRANCH="$(git -C "$ROOT" rev-parse --abbrev-ref HEAD)"
SHA="$(git -C "$ROOT" rev-parse HEAD)"
API_BASE_URL="${CODE_STRIKE_API_BASE_URL:-http://127.0.0.1:8000/api/v1}"
NO_CONFIG_BASE_URL="${CODE_STRIKE_API_NO_CONFIG_BASE_URL:-}"

mkdir -p "$RESULTS" "$SHOTS"
cd "$ROOT"

run_check() {
  local file="$1"
  local description="$2"
  shift 2
  {
    echo "check      : $description"
    echo "command    : $*"
    echo "branch     : $BRANCH"
    echo "sha        : $SHA"
    echo "executed   : $(date -u +'%Y-%m-%dT%H:%M:%SZ')"
    echo "--- output ---"
  } > "$file"
  "$@" >> "$file" 2>&1
  local status=$?
  {
    echo "--- end of output ---"
    echo "exit code  : $status"
    echo "result     : $([ $status -eq 0 ] && echo PASS || echo FAIL)"
  } >> "$file"
  echo "$file -> exit $status"
}

if [ -n "${CODE_STRIKE_PRODUCTION_TOKEN:-}" ]; then
  # The token is read from the environment inside the check, so it never
  # reaches the command line that this log records.
  export CODE_STRIKE_PRODUCTION_TOKEN
  run_check "$RESULTS/01-production-planner-api.txt" \
    "The Planner request matrix against the live deployment" \
    bash -c "cd '$ROOT' && node scripts/verify-planner-production-api.mjs --base '${CODE_STRIKE_PRODUCTION_BASE_URL:-http://43.161.221.140/api/v1}' --token \"\$CODE_STRIKE_PRODUCTION_TOKEN\" --date 2026-11-29"
else
  {
    echo "check      : The Planner request matrix against the live deployment"
    echo "command    : node scripts/verify-planner-production-api.mjs --base <host> --token <token>"
    echo "branch     : $BRANCH"
    echo "sha        : $SHA"
    echo "executed   : $(date -u +'%Y-%m-%dT%H:%M:%SZ')"
    echo "--- output ---"
    echo "CODE_STRIKE_PRODUCTION_TOKEN was not set, so the live deployment was not called."
    echo "--- end of output ---"
    echo "exit code  : 2"
    echo "result     : FAIL"
  } > "$RESULTS/01-production-planner-api.txt"
  echo "$RESULTS/01-production-planner-api.txt -> exit 2 (not run)"
fi

run_check "$RESULTS/02-type-check.txt" "The workspace type check" \
  bash -c "cd '$ROOT' && pnpm type-check"

run_check "$RESULTS/03-frontend-unit-tests.txt" "The frontend unit tests" \
  bash -c "cd '$ROOT' && pnpm --filter @codestrike/student-app test:mock"

run_check "$RESULTS/04-admin-web-tests.txt" "The administration console unit tests" \
  bash -c "cd '$ROOT' && pnpm --filter @codestrike/admin-web test"

run_check "$RESULTS/05-backend-pytest-mysql84.txt" "The backend tests against MySQL 8.4" \
  bash -c "cd '$ROOT' && bash scripts/run-with-server-env.sh ./.venv/Scripts/python.exe -m pytest tests/"

# The end-to-end files read the administrator credentials under two different
# names. The environment file holds one of them, so the other is exported from
# it as well; otherwise the notification test skips itself.
ADMIN_ENV="set -a && . apps/server/.env && set +a && export CODE_STRIKE_ADMIN_USERNAME=\"\$CODESTRIKE_ADMIN_USERNAME\" CODE_STRIKE_ADMIN_PASSWORD=\"\$CODESTRIKE_ADMIN_PASSWORD\""

if [ -n "$NO_CONFIG_BASE_URL" ]; then
  run_check "$RESULTS/06-student-app-e2e.txt" "The student app end-to-end tests against MySQL 8.4" \
    bash -c "cd '$ROOT' && $ADMIN_ENV && CODE_STRIKE_API_BASE_URL='$API_BASE_URL' CODE_STRIKE_API_NO_CONFIG_BASE_URL='$NO_CONFIG_BASE_URL' pnpm --filter @codestrike/student-app test:e2e"
else
  run_check "$RESULTS/06-student-app-e2e.txt" "The student app end-to-end tests against MySQL 8.4" \
    bash -c "cd '$ROOT' && $ADMIN_ENV && CODE_STRIKE_API_BASE_URL='$API_BASE_URL' pnpm --filter @codestrike/student-app test:e2e"
fi

run_check "$RESULTS/07-build-student-h5.txt" "The H5 production build" \
  bash -c "cd '$ROOT' && VITE_USE_MOCK=false VITE_API_BASE_URL=/api/v1 pnpm build:student:h5"

run_check "$RESULTS/08-build-student-mp-weixin.txt" "The WeChat mini program production build" \
  bash -c "cd '$ROOT' && VITE_USE_MOCK=false VITE_API_BASE_URL=/api/v1 pnpm build:student:mp-weixin"

run_check "$RESULTS/09-build-admin.txt" "The administration console production build" \
  bash -c "cd '$ROOT' && pnpm build:admin"

run_check "$RESULTS/10-wechat-method-support.txt" \
  "The HTTP methods the WeChat mini program runtime accepts, measured in the developer tools simulator" \
  bash -c "cd '$ROOT' && node scripts/verify-wechat-method-support.mjs --wait 45"

run_check "$RESULTS/13-post-route-aliases.txt" \
  "The POST compatibility routes compared with the PATCH routes they mirror" \
  bash -c "cd '$ROOT' && bash scripts/run-with-server-env.sh ./.venv/Scripts/python.exe '$ROOT/scripts/verify-planner-route-aliases.py'"

echo ""
echo "the evidence of the planner production hotfix is in $EVIDENCE"
