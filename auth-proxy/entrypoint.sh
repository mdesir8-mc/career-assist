#!/bin/sh
set -e

# Generate htpasswd from env vars at startup (never bake credentials into image)
htpasswd -bc /etc/nginx/.htpasswd "${AUTH_USER}" "${AUTH_PASSWORD}"

# Substitute UPSTREAM_URL into nginx config
envsubst '${UPSTREAM_URL}' < /etc/nginx/nginx.conf > /tmp/nginx.conf
exec nginx -c /tmp/nginx.conf -g "daemon off;"
