// What Next.js gives to code on the server: the cookies and headers of one request. A test sets them with `request`.
let jar = new Map();
let written = [];
let sent = new Headers();
exports.request = ({ cookies = {}, headers = {} } = {}) => {
  jar = new Map(Object.entries(cookies));
  written = [];
  sent = new Headers(headers);
};
/** Every cookie that was set: name, value and rules. */
exports.written = () => written;
exports.cookies = async () => ({
  get: (name) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
  getAll: () => [...jar].map(([name, value]) => ({ name, value })),
  set: (name, value, rules) => {
    written.push({ name, value, ...rules });
    if (rules?.maxAge === 0) jar.delete(name);
    else jar.set(name, value);
  },
  delete: () => {
    throw new Error('A cookie with "__Host-" can only be removed with its rules. Use set() and maxAge: 0');
  },
});
exports.headers = async () => sent;
