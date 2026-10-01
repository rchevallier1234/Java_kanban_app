FROM nginx:alpine

RUN apk add --no-cache openssl

ENV DOMAIN=localhost

COPY templates /etc/nginx/templates
COPY docker-entrypoint.d/40-ssl-bootstrap.sh /docker-entrypoint.d/
RUN chmod +x /docker-entrypoint.d/40-ssl-bootstrap.sh
COPY static /usr/share/nginx/html

EXPOSE 80 443
