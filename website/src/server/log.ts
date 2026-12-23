type Facts = Record<string, string | number | undefined>;
const line = (level: string, message: string, facts: Facts) =>
  JSON.stringify({ "@timestamp": new Date().toISOString(), level, message, ...facts });

/** One line of JSON per event, like the logs of the backend. Never a name, a token, or what somebody typed. */
export const log = {
  info: (message: string, facts: Facts = {}) => console.log(line("INFO", message, facts)),
  warn: (message: string, facts: Facts = {}) => console.warn(line("WARN", message, facts)),
  error: (message: string, facts: Facts = {}) => console.error(line("ERROR", message, facts)),
};

const id = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** "/parts/{id}" instead of a real address, because one can hold the secret of an invitation or the code of a label. */
export const pattern = (path: string) =>
  path
    .split("/")
    .map((part) => (id.test(part) ? "{id}" : part.length > 24 ? "{secret}" : part))
    .join("/");
