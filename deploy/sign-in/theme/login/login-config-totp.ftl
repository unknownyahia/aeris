<#-- A second step: an app on the phone shows a number that changes every 30 seconds. -->
<#import "template.ftl" as layout>
<#import "password-commons.ftl" as passwordCommons>
<@layout.registrationLayout displayMessage=!messagesPerField.existsError('totp','userLabel'); section>
  <#if section = "header">
    ${msg("loginTotpTitle")}
  <#elseif section = "form">
    <ol class="k-steps" id="kc-totp-settings">
      <li><p>${msg("aerisStepApp")}</p></li>
      <li>
        <#if mode?? && mode = "manual">
          <p>${msg("aerisStepType")}</p>
          <p class="k-secret" id="kc-totp-secret-key" dir="ltr">${totp.totpSecretEncoded}</p>
          <p><a href="${totp.qrUrl}" id="mode-barcode">${msg("loginTotpScanBarcode")}</a></p>
        <#else>
          <p>${msg("aerisStepScan")}</p>
          <img class="k-code" id="kc-totp-secret-qr-code" src="data:image/png;base64, ${totp.totpSecretQrCode}" width="196" height="196" alt="${msg("aerisStepPicture")}">
          <p><a href="${totp.manualUrl}" id="mode-manual">${msg("loginTotpUnableToScan")}</a></p>
        </#if>
      </li>
      <li><p>${msg("aerisStepNumber")}</p></li>
    </ol>
    <form action="${url.loginAction}" id="kc-totp-settings-form" method="post">
      <div class="k-row">
        <label for="totp" class="k-label">${msg("authenticatorCode")}</label>
        <input type="text" id="totp" name="totp" class="k-input k-number" autocomplete="one-time-code" inputmode="numeric" dir="ltr"<#if messagesPerField.existsError('totp')> aria-invalid="true" aria-describedby="totp-error"</#if>>
        <#if messagesPerField.existsError('totp')><span id="totp-error" class="k-error" role="alert">${kcSanitize(messagesPerField.get('totp'))?no_esc}</span></#if>
        <input type="hidden" id="totpSecret" name="totpSecret" value="${totp.totpSecret}">
        <#if mode??><input type="hidden" id="mode" name="mode" value="${mode}"></#if>
      </div>
      <div class="k-row">
        <label for="userLabel" class="k-label">${msg("loginTotpDeviceName")}</label>
        <input type="text" id="userLabel" name="userLabel" class="k-input" autocomplete="off"<#if messagesPerField.existsError('userLabel')> aria-invalid="true" aria-describedby="label-error"</#if>>
        <#if messagesPerField.existsError('userLabel')><span id="label-error" class="k-error" role="alert">${kcSanitize(messagesPerField.get('userLabel'))?no_esc}</span></#if>
      </div>
      <@passwordCommons.logoutOtherSessions/>
      <div id="kc-form-buttons">
        <input type="submit" class="a-button a-button-main a-button-large" id="saveTOTPBtn" value="${msg("doSubmit")}">
        <#if isAppInitiatedAction??><button type="submit" class="a-button a-button-plain a-button-large" name="cancel-aia" value="true">${msg("doCancel")}</button></#if>
      </div>
    </form>
  </#if>
</@layout.registrationLayout>
