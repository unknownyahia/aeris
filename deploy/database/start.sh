#!/bin/sh
# PostgreSQL accepts its key only when nobody else can read the file, so it gets a private copy in memory.
set -eu
cp /run/secrets/database.key /run/tls/database.key
chmod 600 /run/tls/database.key
# "jit" would compile large questions before it answers them. That helps reports that run for minutes. Our questions take some
# milliseconds, and compiling one takes 400.
exec docker-entrypoint.sh postgres \
  -c hba_file=/aeris/pg_hba.conf \
  -c ssl=on -c ssl_cert_file=/run/secrets/database.pem -c ssl_key_file=/run/tls/database.key \
  -c ssl_min_protocol_version=TLSv1.3 \
  -c password_encryption=scram-sha-256 \
  -c shared_buffers=192MB -c effective_cache_size=512MB -c max_connections=80 \
  -c jit=off \
  -c log_min_duration_statement=1000 -c log_connections=off -c log_statement=none \
  -c idle_in_transaction_session_timeout=60s
