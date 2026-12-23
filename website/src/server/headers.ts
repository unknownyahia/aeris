/** The camera reads labels and takes photos. Everything else that a browser can do is off, on every page. */
const allowed = ["camera", "clipboard-write", "fullscreen"];
const off = [
  "accelerometer",
  "clipboard-read",
  "display-capture",
  "encrypted-media",
  "gamepad",
  "geolocation",
  "gyroscope",
  "hid",
  "idle-detection",
  "local-fonts",
  "magnetometer",
  "microphone",
  "midi",
  "payment",
  "picture-in-picture",
  "publickey-credentials-get",
  "screen-wake-lock",
  "serial",
  "storage-access",
  "usb",
  "window-management",
  "xr-spatial-tracking",
];
const permissions = [...allowed.map((x) => `${x}=(self)`), ...off.map((x) => `${x}=()`)].join(", ");

/**
 * What the browser may load and run on a page. Only scripts with the word of this one answer run, and what those
 * load themselves. `style-src-attr` lets a page place and size things, for example the bar of a battery at 83%.
 *
 * Without a word, no program runs at all, and the browser does not even fetch one. That is for the page behind a label:
 * strangers open it with an old phone and a weak signal, and it needs none.
 */
export function pagePolicy(word: string | null, https: boolean, development = false): string {
  return [
    "default-src 'none'",
    word === null
      ? "script-src 'none'"
      : `script-src 'nonce-${word}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}`,
    `style-src 'self'${word === null ? "" : ` 'nonce-${word}'`}`,
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "connect-src 'self'",
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "form-action 'self'",
    "base-uri 'none'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    ...(https ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}
/** For everything that is not a page. If somebody opens it as one, nothing runs. */
export const filePolicy = "default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'";

/** Every answer of the website carries these, also pictures, errors and the health page. */
export function headersFor(policy: string, https: boolean): Record<string, string> {
  return {
    "Content-Security-Policy": policy,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": permissions,
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    // Only over https, because a browser would refuse the plain address of this computer from then on.
    ...(https ? { "Strict-Transport-Security": "max-age=31536000; includeSubDomains" } : {}),
  };
}
