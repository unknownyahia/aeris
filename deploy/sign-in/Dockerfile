# The sign-in service: Keycloak, prepared once so it starts quickly and never changes itself.
FROM quay.io/keycloak/keycloak:26.8.4@sha256:2fb894a2f22d48cecaf538fa7c552e6cbd8958dbd4f39f5c2718fbdf37778b17 AS build
ENV KC_DB=postgres KC_HEALTH_ENABLED=true
# What AERIS does not use is not there at all. "account" would be a second website for people; ours has /settings/account.
# Some things stay although nobody uses them (organization, web-authn, passkeys, recovery-codes, kerberos): the steps of
# signing in that Keycloak wrote into the database name them, and without them nobody could sign in any more.
ENV KC_FEATURES_DISABLED=account,account-api,admin-fine-grained-authz,authorization,ciba,client-auth-federated,client-secret-rotation,device-flow,identity-brokering-api,impersonation,jwt-authorization-grant,kubernetes-service-accounts,opentelemetry,scim-api,step-up-authentication,step-up-authentication-saml,token-exchange-standard,twitter-broker,update-email,user-event-metrics,workflows
COPY theme/ /opt/keycloak/themes/aeris/
# Colours, letters and forms are the website's own files, so both always look the same.
COPY --from=website src/ui/tokens.css src/ui/ui.css src/screens/screens.css /opt/keycloak/themes/aeris/login/resources/css/
COPY --from=website src/ui/fonts/archivo.woff2 src/ui/fonts/archivo-more.woff2 src/ui/fonts/plex-arabic-400.woff2 src/ui/fonts/plex-arabic-700.woff2 /opt/keycloak/themes/aeris/login/resources/fonts/
RUN /opt/keycloak/bin/kc.sh build

FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS passwords
COPY passwords/ /passwords/
RUN node /passwords/make-list.mjs /passwords/known.txt

FROM quay.io/keycloak/keycloak:26.8.4@sha256:2fb894a2f22d48cecaf538fa7c552e6cbd8958dbd4f39f5c2718fbdf37778b17
COPY --from=passwords /passwords/known.txt /aeris/passwords/
COPY --from=build /opt/keycloak/ /opt/keycloak/
COPY start.sh healthy.sh /aeris/
USER 1000
ENTRYPOINT ["bash", "/aeris/start.sh"]
