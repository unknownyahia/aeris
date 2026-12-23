/** Runs once when the website starts. It removes the sessions that are over, and it looks after the backend. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const [{ setting }, { sessions }, { reason }, { log }, { answers }, { BackendWatch, post }] =
    await Promise.all([
      import("./server/settings"),
      import("./server/all-sessions"),
      import("./server/answers"),
      import("./server/log"),
      import("./server/neighbours"),
      import("./server/watch"),
    ]);
  if (!setting("DATABASE_HOST")) return; // only previews, no sessions
  const sweep = () =>
    sessions()
      .sweep()
      .catch((problem) => log.error("Old sessions could not be removed", { reason: reason(problem) }));
  setInterval(sweep, 3600_000).unref();
  const backend = setting("BACKEND_HEALTH_ADDRESS");
  if (!backend) return;
  const watch = new BackendWatch(
    () => answers(`${backend}/live`),
    (body) => post(setting("ALERT_ADDRESS"), body),
  );
  setInterval(() => void watch.look(), 30_000).unref();
}
