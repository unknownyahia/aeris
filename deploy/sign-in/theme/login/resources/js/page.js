// The small things that the sign-in pages do by themselves.
import { checkAuthSession, startSessionPolling } from "./authChecker.js";

// Several windows: this page goes on when the same person signs in elsewhere, and it loads again when another window
// has begun a newer sign-in. Both functions come from Keycloak.
const { elsewhere, session } = document.body.dataset;
if (elsewhere) startSessionPolling(elsewhere);
if (session) checkAuthSession(session);

// After a wrong password the address holds a code that works once. Without the code, loading the page again just shows
// the form again. Keycloak would write a script into the page for this, and our pages allow no script inside a page.
const here = new URL(location.href);
if (here.searchParams.has("session_code")) {
  here.searchParams.delete("session_code");
  history.replaceState({}, "", here);
}
