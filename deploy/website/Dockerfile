# The website and its own server. Built inside Docker, so the result is the same on every computer.
FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS build
ARG HTTPS_PROXY="" NO_PROXY=""
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /build
COPY package.json package-lock.json ./
RUN --mount=type=cache,id=aeris-npm,target=/root/.npm --mount=type=secret,id=build-ca sh -eu -c '\
  if [ -s /run/secrets/build-ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build-ca; fi; \
  npm ci --no-audit --no-fund'
COPY . .
# The image holds what runs, and not its source.
RUN npm run build && test ! -e .next/standalone/src && cp -r .next/static .next/standalone/.next/static && mkdir -p .next/standalone/.next/cache

FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3206 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build --chown=0:0 /build/.next/standalone/ ./
USER 1000:1000
EXPOSE 3206
CMD ["node", "server.js"]
