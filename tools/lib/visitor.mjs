// A very small web browser: it keeps cookies, follows links and fills in the sign-in page. For checks only.
/** `copied` are the cookies of another browser, as a thief would have them. */
export function visitor(copied = []) {
  const jar = new Map(copied.map((c) => [`${c.host} ${c.path} ${c.name}`, c]));
  const forHost = (url) => {
    const { hostname, port, pathname } = new URL(url);
    return [...jar.values()].filter((c) => c.host === `${hostname}:${port}` && pathname.startsWith(c.path));
  };
  async function go(url, { method = "GET", form, headers = {}, json, text } = {}) {
    const cookies = forHost(url);
    const answer = await fetch(url, {
      method: form || json !== undefined ? (method === "GET" ? "POST" : method) : method,
      redirect: "manual",
      headers: {
        accept: "text/html,application/json",
        ...(cookies.length ? { cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") } : {}),
        ...(json !== undefined ? { "content-type": "application/json" } : {}),
        ...(form || json !== undefined ? { origin: new URL(url).origin } : {}),
        ...headers,
      },
      body: form ? new URLSearchParams(form) : json !== undefined ? JSON.stringify(json) : text,
      signal: AbortSignal.timeout(30_000),
    });
    const { hostname, port } = new URL(url);
    for (const line of answer.headers.getSetCookie()) {
      const [pair, ...rest] = line.split(";").map((x) => x.trim());
      const name = pair.slice(0, pair.indexOf("="));
      const value = pair.slice(pair.indexOf("=") + 1);
      const setting = (key) => rest.find((x) => x.toLowerCase().startsWith(`${key}=`))?.split("=")[1];
      const path = setting("path") ?? "/";
      const over = setting("max-age") === "0" || (setting("expires") && Date.parse(rest.find((x) => /^expires=/i.test(x)).slice(8)) < Date.now());
      const key = `${hostname}:${port} ${path} ${name}`;
      if (over || !value) jar.delete(key);
      else jar.set(key, { host: `${hostname}:${port}`, path, name, value, line });
    }
    return { url, status: answer.status, headers: answer.headers, text: await answer.text(), to: answer.headers.get("location") };
  }
  /** Listens to what a page is told while it is open (server-sent events). `next` waits for the next news. */
  async function listen(url) {
    const leave = new AbortController();
    const cookie = forHost(url).map((c) => `${c.name}=${c.value}`).join("; ");
    const answer = await fetch(url, { headers: { accept: "text/event-stream", cookie }, signal: leave.signal });
    if (answer.status !== 200) throw new Error(`${url} answered ${answer.status}`);
    const reader = answer.body.pipeThrough(new TextDecoderStream()).getReader();
    let heard = "";
    async function next() {
      for (;;) {
        const end = heard.indexOf("\n\n");
        if (end >= 0) {
          const [name, data] = ["event", "data"].map((word) => heard.slice(0, end).match(new RegExp(`^${word}: ?(.*)$`, "m"))?.[1]);
          heard = heard.slice(end + 2);
          if (name) return { name, data: JSON.parse(data) };
          continue;
        }
        const wait = setTimeout(() => leave.abort(new Error("Nothing came over the line for 20 seconds")), 20_000);
        const { done, value } = await reader.read().finally(() => clearTimeout(wait));
        if (done) throw new Error("The line has ended");
        heard += value;
      }
    }
    return { next, close: () => leave.abort() };
  }
  /** Follows redirects like a browser does. */
  async function open(url, options) {
    let page = await go(url, options);
    for (let i = 0; page.to && page.status >= 300 && page.status < 400; i++) {
      if (i > 12) throw new Error(`Too many redirects at ${page.url}`);
      page = await go(new URL(page.to, page.url).href);
    }
    return page;
  }
  const plain = (text) => text.replaceAll("&amp;", "&").replaceAll("&#39;", "'").replaceAll("&quot;", '"');
  /** Signs in on the page of the sign-in service and comes back, to the first page or to another one. */
  async function signIn(website, username, password, { to = "/" } = {}) {
    const page = await open(`${website}/auth/signin?return=${encodeURIComponent(to)}`);
    const action = page.text.match(/<form[^>]*id="kc-form-login"[^>]*action="([^"]+)"/)?.[1];
    if (!action) throw new Error(`No sign-in form at ${new URL(page.url).origin}${new URL(page.url).pathname} (${page.status})`);
    const back = await open(plain(action), { form: { username, password, credentialId: "" } });
    if (new URL(back.url).origin !== website) throw new Error(`Signing in as ${username} was refused (${back.status})`);
    return back;
  }
  /** Signs out on the page of the sign-in service itself, without AERIS. */
  async function leaveAt(service) {
    const page = await open(`${service}/realms/aeris/protocol/openid-connect/logout`);
    const action = page.text.match(/<form[^>]*action="([^"]+)"/)?.[1];
    if (!action) throw new Error(`No sign-out form at the sign-in service (${page.status})`);
    const code = page.text.match(/name="session_code"[^>]*value="([^"]*)"/)?.[1] ?? "";
    return open(new URL(plain(action), page.url).href, { form: { session_code: code, confirmLogout: "yes" } });
  }
  /**
   * Sends a form of the website, exactly as the browser does when a person presses "Save". `name` is the property that
   * holds the action on the page, for example "add". Gives back what the form gets: { ok, value } or { ok, code }.
   */
  async function press(url, name, ...content) {
    const page = await open(url);
    const flight = [...page.text.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)].map(([, piece]) => JSON.parse(piece)).join("");
    const row = (number) => flight.match(new RegExp(`^${number}:(.*)$`, "m"))?.[1];
    const action = JSON.parse(row(flight.match(new RegExp(`"${name}":"\\$h([0-9a-f]+)"`))?.[1]) ?? "null");
    if (!action) throw new Error(`${url} has no form with the name ${name} (${page.status})`);
    const known = action.bound ? JSON.parse(row(action.bound.replace("$@", ""))) : [];
    const answer = await go(url, {
      method: "POST",
      headers: { "next-action": action.id, accept: "text/x-component", "content-type": "text/plain;charset=UTF-8", origin: new URL(url).origin },
      text: JSON.stringify([...known, ...content]),
    });
    const result = answer.text.match(/^1:(\{.*)$/m)?.[1];
    if (!result) throw new Error(`The form ${name} at ${url} answered ${answer.status}: ${answer.text.slice(0, 300)}`);
    return JSON.parse(result);
  }
  return { go, open, listen, press, signIn, leaveAt, cookies: () => [...jar.values()] };
}
