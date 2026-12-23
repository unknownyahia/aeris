<#-- No script stands in the page itself, so the browser may refuse every script that does (script-src 'self').
     The frame of every sign-in page: the battery on the left, the form on the right, like the first page of the website. -->
<#macro registrationLayout bodyClass="" displayInfo=false displayMessage=true displayRequiredFields=false>
<!DOCTYPE html>
<html lang="${lang}" dir="${(locale.rtl!false)?then('rtl','ltr')}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="robots" content="noindex, nofollow">
  <meta name="color-scheme" content="light dark">
  <title>${title!}</title>
  <link rel="icon" href="${url.resourcesPath}/img/icon.svg" type="image/svg+xml">
  <#list properties.styles?split(' ') as style><link rel="stylesheet" href="${url.resourcesPath}/${style}"></#list>
  <#if scripts??><#list scripts as script><script src="${script}"></script></#list></#if>
  <script type="module" src="${url.resourcesPath}/js/page.js"></script>
</head>
<body data-page-id="login-${pageId}" data-elsewhere="${url.ssoLoginInOtherTabsUrl!}" data-session="${(authenticationSession.authSessionIdHash)!}">
<div class="s-sign-in">
  <div dir="ltr"><#include "battery.ftl"></div>
  <main>
    <header class="k-top">
      <span class="a-logo"><#include "sign.ftl"><span lang="en">AERIS</span></span>
      <#if realm.internationalizationEnabled && locale.supported?size gt 1>
        <nav aria-label="${msg("languages")}">
          <#list locale.supported as l><#if l.languageTag != locale.currentLanguageTag><a lang="${l.languageTag}" href="${l.url}">${(l.languageTag = "ar")?then("العربية", "English")}</a></#if></#list>
        </nav>
      </#if>
    </header>
    <div>
      <h1 class="a-title k-title"><#nested "header"></h1>
      <#if auth?has_content && auth.showUsername() && !auth.showResetCredentials()>
        <#nested "show-username">
        <p class="a-lead k-who">${auth.attemptedUsername} <a href="${url.loginRestartFlowUrl}">${msg("restartLoginTooltip")}</a></p>
      </#if>
      <#if displayMessage && message?has_content && (message.type != 'warning' || !isAppInitiatedAction??)>
        <p class="k-message k-${message.type}" role="${(message.type = 'error')?then('alert','status')}">${kcSanitize(message.summary)?no_esc}</p>
      </#if>
      <#nested "form">
      <#if auth?has_content && auth.showTryAnotherWayLink()>
        <form action="${url.loginAction}" method="post"><input type="hidden" name="tryAnotherWay" value="on"><button class="a-button a-button-quiet" type="submit">${msg("doTryAnotherWay")}</button></form>
      </#if>
      <#nested "socialProviders">
      <#if displayInfo><div class="k-more"><#nested "info"></div></#if>
    </div>
    <p class="a-note">${msg("aerisNoPassword")}</p>
  </main>
</div>
</body>
</html>
</#macro>
