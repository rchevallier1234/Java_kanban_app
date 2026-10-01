#!/bin/sh
set -eu

SSL_DIR=/etc/nginx/ssl
CERT="$SSL_DIR/fullchain.pem"
KEY="$SSL_DIR/privkey.pem"
RELOAD_INTERVAL="${SSL_RELOAD_INTERVAL:-300}"

mkdir -p "$SSL_DIR"

if [ ! -s "$CERT" ] || [ ! -s "$KEY" ]; then
    echo "40-ssl-bootstrap: no certificate found, generating a temporary self-signed one for ${DOMAIN}"
    openssl req -x509 -nodes -newkey rsa:2048 -days 1 \
        -keyout "$KEY" -out "$CERT" \
        -subj "/CN=${DOMAIN}" >/dev/null 2>&1
fi

# Certbot writes renewed certificates into the shared volume: reload nginx when they change.
(
    last="$(sha256sum "$CERT" | cut -d' ' -f1)"
    while sleep "$RELOAD_INTERVAL"; do
        current="$(sha256sum "$CERT" 2>/dev/null | cut -d' ' -f1 || true)"
        if [ -n "$current" ] && [ "$current" != "$last" ]; then
            echo "40-ssl-bootstrap: certificate changed, reloading nginx"
            nginx -s reload && last="$current"
        fi
    done
) >/proc/1/fd/1 2>&1 &
