#!/bin/sh
set -eu

WEBROOT=/var/www/certbot
SSL_DIR=/etc/nginx/ssl
RENEW_INTERVAL="${CERTBOT_RENEW_INTERVAL:-12h}"

if [ -z "${DOMAIN:-}" ] || [ "$DOMAIN" = "localhost" ]; then
    echo "certbot: DOMAIN is not set to a public domain, skipping certificate management"
    while :; do sleep 3600; done
fi

LIVE_DIR="/etc/letsencrypt/live/${DOMAIN}"

if [ -z "${CERTBOT_EMAIL:-}" ]; then
    echo "certbot: CERTBOT_EMAIL is required" >&2
    exit 1
fi

STAGING_FLAG=""
if [ "${CERTBOT_STAGING:-0}" = "1" ]; then
    STAGING_FLAG="--staging"
fi

install_certs() {
    if [ -s "$LIVE_DIR/fullchain.pem" ] && [ -s "$LIVE_DIR/privkey.pem" ]; then
        cp -L "$LIVE_DIR/fullchain.pem" "$SSL_DIR/fullchain.pem.tmp"
        cp -L "$LIVE_DIR/privkey.pem" "$SSL_DIR/privkey.pem.tmp"
        mv "$SSL_DIR/privkey.pem.tmp" "$SSL_DIR/privkey.pem"
        mv "$SSL_DIR/fullchain.pem.tmp" "$SSL_DIR/fullchain.pem"
    fi
}

# nginx must be serving the ACME challenge on port 80 before the first request.
sleep 5

until certbot certonly \
    --webroot -w "$WEBROOT" \
    -d "$DOMAIN" \
    --email "$CERTBOT_EMAIL" \
    --agree-tos \
    --non-interactive \
    --no-eff-email \
    --keep-until-expiring \
    $STAGING_FLAG; do
    echo "certbot: certificate request failed, retrying in 1h"
    sleep 1h
done

install_certs

while :; do
    sleep "$RENEW_INTERVAL"
    certbot renew --webroot -w "$WEBROOT" --non-interactive || true
    install_certs
done
