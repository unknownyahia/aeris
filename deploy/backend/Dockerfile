# The backend. Built inside Docker, so the computer needs no Java for "aeris start".
FROM maven:3.10.3-eclipse-temurin-21-alpine@sha256:b89cbcae2f19f63762f2d10964c2e3d87000ad8532ff04c4cebc19ef0d115f2e AS build
ARG HTTPS_PROXY="" NO_PROXY=""
WORKDIR /build
COPY pom.xml ./
COPY src src
# Some companies allow downloads only through a proxy (HTTPS_PROXY), and some open encrypted traffic.
# There, the build also trusts their certificate (AERIS_BUILD_CA).
RUN --mount=type=cache,id=aeris-maven,target=/root/.m2 --mount=type=secret,id=build-ca sh -eu -c '\
  csplit -s -z -f /tmp/ca- /run/secrets/build-ca "/BEGIN CERTIFICATE/" "{*}" 2>/dev/null || true; \
  for one in /tmp/ca-*; do if [ -s "$one" ]; then keytool -importcert -noprompt -cacerts -storepass changeit -alias "$one" -file "$one"; fi; done; \
  proxy="${HTTPS_PROXY#*://}"; proxy="${proxy%/}"; \
  if [ -n "$proxy" ]; then proxy="<proxy><id>network</id><protocol>https</protocol><host>${proxy%:*}</host><port>${proxy##*:}</port></proxy>"; fi; \
  echo "<settings><proxies>$proxy</proxies></settings>" > /tmp/settings.xml; \
  mvn -q -B -ntp -s /tmp/settings.xml -Dmaven.test.skip=true package; \
  java -Djarmode=tools -jar target/aeris-backend-*.jar extract --layers --launcher --destination /layers'

FROM eclipse-temurin:21-jre-alpine@sha256:5d7689f47d670aca766b9503a70bccc2d73b4eb9221ae8f714ae958313c4ce70
# The folder for photos and reports is empty here. Docker gives a new volume the owner of this folder.
RUN addgroup -g 1000 aeris && adduser -D -H -u 1000 -G aeris aeris && install -d -m 700 -o aeris -g aeris /files
WORKDIR /app
# The parts that change least come first, so an update downloads only what is new.
COPY --from=build /layers/dependencies/ ./
COPY --from=build /layers/spring-boot-loader/ ./
COPY --from=build /layers/snapshot-dependencies/ ./
COPY --from=build /layers/application/ ./
USER 1000:1000
EXPOSE 8280
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=50", "-XX:+ExitOnOutOfMemoryError", "-Djava.security.egd=file:/dev/urandom", "org.springframework.boot.loader.launch.JarLauncher"]
