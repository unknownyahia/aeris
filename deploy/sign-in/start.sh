#!/bin/bash
# Reads the passwords from files, so they never appear in the settings that "docker inspect" shows.
set -eu
KC_DB_PASSWORD="$(cat /run/secrets/sign-in-database)"
KC_BOOTSTRAP_ADMIN_USERNAME=aeris-admin
KC_BOOTSTRAP_ADMIN_PASSWORD="$(cat /run/secrets/sign-in-admin)"
export KC_DB_PASSWORD KC_BOOTSTRAP_ADMIN_USERNAME KC_BOOTSTRAP_ADMIN_PASSWORD
# The realm is loaded once. Later starts leave it alone.
mkdir -p /opt/keycloak/data/import /opt/keycloak/data/tmp
cp /run/secrets/realm.json /opt/keycloak/data/import/aeris-realm.json
# Who signed in, and who could not, stands in the database for 30 days (realm.json, eventsEnabled). It stays out of
# the log, because people sometimes type their password into the field for the name.
# The page for people is plain http, because it is reachable only from this computer. Programs use the encrypted door.
exec /opt/keycloak/bin/kc.sh start --optimized --import-realm --cache=local \
  --http-enabled=true --http-port=8080 \
  --https-port=8443 --https-protocols=TLSv1.3 --https-certificate-file=/run/secrets/sign-in.pem --https-certificate-key-file=/run/secrets/sign-in.key \
  --hostname-backchannel-dynamic=true \
  --http-management-scheme=http \
  --spi-password-policy--password-blacklist--blacklists-path=/aeris/passwords \
  --spi-events-listener--jboss-logging--success-level=debug --spi-events-listener--jboss-logging--error-level=debug \
  --log-console-output=json \
  --log-level=WARN,io.quarkus:INFO,org.keycloak.services:INFO
