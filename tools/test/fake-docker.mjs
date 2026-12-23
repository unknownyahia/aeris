// Plays Docker for the tests: node fake-docker.mjs <mode> ...
const [mode, ...args] = process.argv.slice(2);
const line = args.join(" ");
const answer = (text, code = 0) => {
  process.stdout.write(text);
  process.exit(code);
};
if (line.startsWith("info")) {
  if (mode === "stopped") {
    process.stderr.write("error during connect: the docker daemon is not running");
    process.exit(1);
  }
  answer(mode === "windows" ? "windows 8000000000\n" : "linux 8000000000\n");
}
if (line.startsWith("compose version")) answer("Docker Compose version v5\n");
if (line.startsWith("ps ")) answer(mode === "stranger" ? "abc123\n" : "");
if (line.startsWith("inspect ")) answer(JSON.stringify([{ Name: "/aeris-database-1", Config: { Labels: { "aeris.owner": "someone-else" } }, State: { Running: true }, HostConfig: {} }]));
if (line.startsWith("volume inspect")) mode === "lost" ? answer("another-owner\n") : answer("", 1);
process.stderr.write(`unexpected: docker ${line}`);
process.exit(99);
