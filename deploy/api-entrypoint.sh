#!/bin/sh
set -eu

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  echo "Running Alembic migrations..."
  alembic upgrade head
fi

if [ "$#" -gt 0 ]; then
  exec "$@"
fi

# --no-proxy-headers is explicit rather than relying on the default.
#
# Uvicorn enables ProxyHeadersMiddleware by default. When the socket peer is in
# --forwarded-allow-ips (default 127.0.0.1, or FORWARDED_ALLOW_IPS), that
# middleware copies the X-Forwarded-For value into request.client.host WITHOUT
# validating it. The application performs its own trust validation in
# app/core/client_ip.py: it needs request.client.host to be the genuine socket
# peer so it can decide whether that peer is in TRUSTED_PROXIES before it will
# look at X-Real-IP. A rewritten client.host would hand that decision to the
# caller -- every forged X-Forwarded-For spelling would open its own registration
# bucket -- and the same unvalidated string would also be written into the
# uvicorn access log's client address field.
#
# Trade-off: the uvicorn access log now records the Nginx container address
# rather than the end user. Access logging stays enabled; end-user attribution
# remains in the Nginx access log, where $remote_addr is the real client.
exec uvicorn app.main:app \
  --host 0.0.0.0 \
  --port 8000 \
  --workers "${UVICORN_WORKERS:-2}" \
  --no-proxy-headers
