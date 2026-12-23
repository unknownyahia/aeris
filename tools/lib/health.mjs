// "aeris health": one look at everything that the one who runs AERIS has to know.
const words = (minutes) => {
  const [n, unit] = minutes < 60 ? [Math.max(0, minutes), "minute"] : minutes < 48 * 60 ? [minutes / 60, "hour"] : [minutes / 1440, "day"];
  return `${Math.round(n)} ${unit}${Math.round(n) === 1 ? "" : "s"}`;
};
const names = { website: "Website", backend: "Backend", "sign-in": "Sign-in service", database: "Database" };

/** Returns 0 when nothing needs a person. */
export function healthOf(aeris, { say, now = Date.now() }) {
  let bad = 0;
  const line = (good, text) => {
    if (!good) bad++;
    say(`  ${good ? "ok    " : "LOOK  "} ${text}`);
  };
  say(`\nIs AERIS well? This is ${aeris.version === "local" ? "the version in this folder" : `version ${aeris.version}`}.\n`);
  const running = new Map(aeris.containers().map((c) => [c.Config.Labels["com.docker.compose.service"], c]));
  for (const [service, name] of Object.entries(names)) {
    const state = running.get(service)?.State;
    const well = state?.Running && state.Health?.Status === "healthy";
    line(well, well ? `${name} runs since ${words((now - Date.parse(state.StartedAt)) / 60_000)}` : `${name}: ${state ? (state.Running ? "does not answer" : "has stopped") : "is not there"}`);
  }
  if (running.get("database")?.State.Running) {
    const ask = (question) => aeris.ask(question);
    const [checkpoint] = ask("SELECT extract(epoch FROM clock_timestamp() - max(stored_outside_at)) / 60 FROM history_checkpoint HAVING max(stored_outside_at) IS NOT NULL;");
    line(checkpoint != null && checkpoint < 26 * 60, checkpoint == null ? "No fingerprint of the history yet. The first one comes a minute after the start" : `Last fingerprint of the history: ${words(Number(checkpoint))} ago`);
    const [copy] = ask("SELECT extract(epoch FROM clock_timestamp() - finished_at) / 60 || ' ' || said FROM background_job WHERE name = 'backup';");
    const age = copy && Number(copy.split(" ")[0]);
    if (copy) line(aeris.own.demo || age < 26 * 60, `Last backup: ${words(age)} ago (${copy.slice(copy.indexOf(" ") + 1)})`);
    else line(aeris.own.demo, aeris.own.demo ? "No backup. The sample data needs none" : "There is no backup yet. Type:  aeris backup");
    const open = ask("SELECT rule || ' since ' || to_char(since AT TIME ZONE 'Asia/Qatar', 'DD Mon HH24:MI') || ': ' || detail FROM system_alert WHERE over_at IS NULL ORDER BY since;");
    for (const alert of open) line(false, `${alert} See docs/operations.md`);
    const days = ask("SELECT to_char(day, 'DD Mon') || ' ' || round(100.0 * minutes_ready / greatest(minutes_ready + minutes_not_ready, 1), 1) || ' ' || minutes_ready + minutes_not_ready FROM uptime_day ORDER BY day DESC LIMIT 7;");
    if (days.length) {
      say("\n  Ready for people, of the minutes that the computer was on:");
      for (const row of days) {
        const [d, month, percent, minutes] = row.split(" ");
        say(`    ${d} ${month}   ${percent.padStart(5)}%   ${words(Number(minutes))}`);
      }
    }
  }
  say(bad ? `\n${bad} thing${bad === 1 ? "" : "s"} to look at.` : "\nEverything is well.");
  return bad ? 1 : 0;
}
