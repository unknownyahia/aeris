import { createRemoteJWKSet, jwtVerify } from "jose";
import * as oidc from "openid-client";
import type { Language } from "@/text/language";
import { origin } from "./answers";
import { needSetting, safeAddress, setting } from "./settings";

/**
 * The talk with the sign-in service (Keycloak), with a certified library. AERIS never sees a password. It gets a
 * token that says who the person is, for five minutes, and a second one to ask for the next.
 */
export type Tokens = {
  access: string;
  /** When the access token ends, in milliseconds. */
  accessEnds: number;
  refresh?: string;
};
/** `session` is the number of the session at the sign-in service. */
export type Account = { issuer: string; subject: string; session?: string };
/** What the browser has to bring back, sealed in a cookie for a few minutes. */
export type Flow = { state: string; nonce: string; verifier: string; back: string; until: number };

/** What a person changes about the own account. The sign-in service does it, on pages that look like AERIS. */
const changes = new Map([
  ["password", "UPDATE_PASSWORD"],
  ["second-step", "CONFIGURE_TOTP"],
  ["name", "UPDATE_PROFILE"],
]);
/** The word of the service for a change, or nothing when AERIS does not know it. */
export const changeOf = (word: string | null) => changes.get(word ?? "");

/** The person or the service said no. Trying again does not help. */
export class SignInRefused extends Error {}

let ready: Promise<oidc.Configuration> | undefined;
/** Asks the service for its addresses, once. After a failure the next person asks again. */
export function service(): Promise<oidc.Configuration> {
  return (ready ??= connect().catch((problem) => {
    ready = undefined;
    throw problem;
  }));
}
async function connect(): Promise<oidc.Configuration> {
  const issuer = safeAddress(needSetting("OIDC_ISSUER")).href.replace(/\/$/, "");
  // Where this server reaches the service. The browser may know it under another address.
  const here = safeAddress(setting("OIDC_SERVER_ADDRESS") ?? issuer).href.replace(/\/$/, "");
  const answer = await fetch(`${here}/.well-known/openid-configuration`, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(6000),
  });
  if (!answer.ok) throw new Error(`The sign-in service answered ${answer.status}`);
  const server = (await answer.json()) as oidc.ServerMetadata;
  if (server.issuer !== issuer) throw new Error("Another sign-in service answered");
  for (const name of ["authorization_endpoint", "token_endpoint", "jwks_uri"] as const)
    safeAddress(String(server[name]));
  const configuration = new oidc.Configuration(
    server,
    needSetting("OIDC_CLIENT_ID"),
    { id_token_signed_response_alg: "ES256" },
    oidc.ClientSecretBasic(needSetting("OIDC_CLIENT_SECRET")),
  );
  configuration.timeout = 6;
  // Plain http only on this computer. safeAddress() has checked every address above.
  if (issuer.startsWith("http:")) oidc.allowInsecureRequests(configuration);
  return configuration;
}

/** The address where the person signs in, and what to remember until the person is back. */
export async function start(
  back: string,
  language: Language,
  change?: string,
): Promise<{ to: URL; flow: Flow }> {
  const flow: Flow = {
    state: oidc.randomState(),
    nonce: oidc.randomNonce(),
    verifier: oidc.randomPKCECodeVerifier(),
    back,
    until: Date.now() + 30 * 60_000,
  };
  const to = oidc.buildAuthorizationUrl(await service(), {
    redirect_uri: `${origin()}/auth/callback`,
    scope: "openid profile email",
    state: flow.state,
    nonce: flow.nonce,
    code_challenge: await oidc.calculatePKCECodeChallenge(flow.verifier),
    code_challenge_method: "S256",
    // Its pages speak the language of the page that the person comes from.
    ui_locales: language,
    ...(change ? { kc_action: change } : {}),
  });
  return { to, flow };
}

const tokens = (
  answer: oidc.TokenEndpointResponse & oidc.TokenEndpointResponseHelpers,
  now: number,
): Tokens => {
  if (answer.access_token.length > 6000) throw new Error("The access token is too long");
  return {
    access: answer.access_token,
    accessEnds: now + Math.max(0, answer.expiresIn() ?? 60) * 1000,
    refresh: answer.refresh_token,
  };
};

/** The person is back with a code. The library checks state, nonce, signature, issuer, audience and time. */
export async function finish(search: string, flow: Flow): Promise<{ account: Account; tokens: Tokens }> {
  const configuration = await service();
  try {
    const answer = await oidc.authorizationCodeGrant(
      configuration,
      new URL(`${origin()}/auth/callback${search}`),
      {
        pkceCodeVerifier: flow.verifier,
        expectedState: flow.state,
        expectedNonce: flow.nonce,
        idTokenExpected: true,
      },
    );
    const claims = answer.claims()!;
    const session = typeof claims.sid === "string" ? claims.sid : undefined;
    return {
      account: { issuer: claims.iss, subject: claims.sub, session },
      tokens: tokens(answer, Date.now()),
    };
  } catch (problem) {
    throw asRefusal(problem);
  }
}

/** New tokens for old ones. A SignInRefused means that the session is over, any other error that nobody answered. */
export async function renew(refresh: string, now: number): Promise<Tokens> {
  const configuration = await service();
  try {
    return tokens(await oidc.refreshTokenGrant(configuration, refresh), now);
  } catch (problem) {
    throw asRefusal(problem);
  }
}

/** Ends the session at the sign-in service too, so the next person at this computer has to sign in again. */
export async function leave(refresh: string): Promise<void> {
  const configuration = await service();
  const { issuer, end_session_endpoint: address } = configuration.serverMetadata();
  if (!address) return;
  // The service names this address as browsers know it. Behind the same path it also stands where this server is.
  const here = setting("OIDC_SERVER_ADDRESS") ?? issuer;
  const answer = await fetch(address.startsWith(issuer) ? here + address.slice(issuer.length) : address, {
    method: "POST",
    body: new URLSearchParams({
      client_id: needSetting("OIDC_CLIENT_ID"),
      client_secret: needSetting("OIDC_CLIENT_SECRET"),
      refresh_token: refresh,
    }),
    redirect: "error",
    signal: AbortSignal.timeout(6000),
  });
  if (!answer.ok) throw new Error(`The sign-in service answered ${answer.status} to a sign-out`);
}

let keys: { address: string; set: ReturnType<typeof createRemoteJWKSet> } | undefined;
/** The service tells the website that somebody signed out elsewhere (OpenID Connect Back-Channel Logout 1.0). */
export async function whoLeft(logoutToken: string): Promise<Account> {
  const server = (await service()).serverMetadata();
  const address = String(server.jwks_uri);
  if (keys?.address !== address) keys = { address, set: createRemoteJWKSet(new URL(address)) };
  const { payload } = await jwtVerify(logoutToken, keys.set, {
    issuer: server.issuer,
    audience: needSetting("OIDC_CLIENT_ID"),
    algorithms: ["ES256"],
    typ: "logout+jwt", // so nobody can use another kind of token for this
    maxTokenAge: "5 minutes",
    clockTolerance: "30 seconds",
  });
  const events = payload.events as Record<string, unknown> | undefined;
  if (!events || !("http://schemas.openid.net/event/backchannel-logout" in events) || "nonce" in payload)
    throw new SignInRefused("This is not a sign-out message");
  const session = typeof payload.sid === "string" ? payload.sid : undefined;
  if (!payload.sub && !session) throw new SignInRefused("The message does not say who signed out");
  return { issuer: server.issuer, subject: payload.sub ?? "", session };
}

/** Answers with an error code are a clear no. Everything else is a service that could not be reached. */
function asRefusal(problem: unknown): Error {
  if (problem instanceof oidc.ResponseBodyError && problem.status < 500)
    return new SignInRefused(problem.error, { cause: problem });
  if (problem instanceof oidc.AuthorizationResponseError)
    return new SignInRefused(problem.error, { cause: problem });
  return problem instanceof Error ? problem : new Error(String(problem));
}
