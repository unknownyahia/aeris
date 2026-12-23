// Makes the certificates for the talk between the parts of AERIS on one computer. No other program is needed.
// One small certificate office (CA) signs one certificate per part. Its key is thrown away right after signing,
// so nobody can ever make another certificate that these parts trust.
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";

const tag = (number, ...content) => {
  const body = Buffer.concat(content);
  const size = [];
  if (body.length < 128) size.push(body.length);
  else {
    for (let n = body.length; n; n >>= 8) size.unshift(n & 255);
    size.unshift(128 | size.length);
  }
  return Buffer.concat([Buffer.from([number, ...size]), body]);
};
const sequence = (...items) => tag(0x30, ...items);
const set = (...items) => tag(0x31, ...items);
const octets = (content) => tag(0x04, content);
const bits = (content, unused = 0) => tag(0x03, Buffer.from([unused]), content);
const yes = tag(0x01, Buffer.from([255]));
const text = (value) => tag(0x0c, Buffer.from(value, "utf8"));
const number = (bytes) => tag(0x02, bytes[0] & 128 ? Buffer.concat([Buffer.from([0]), bytes]) : bytes);
const oid = (dotted) => {
  const [first, second, ...rest] = dotted.split(".").map(Number);
  const bytes = [first * 40 + second];
  for (let part of rest) {
    const piece = [part & 127];
    while ((part >>= 7)) piece.unshift((part & 127) | 128);
    bytes.push(...piece);
  }
  return tag(0x06, Buffer.from(bytes));
};
const time = (date) => tag(0x18, Buffer.from(date.toISOString().replace(/[-:T]|\.\d+/g, "")));
const name = (common) => sequence(set(sequence(oid("2.5.4.3"), text(common))));
const extension = (id, critical, content) => sequence(oid(id), ...(critical ? [yes] : []), octets(content));
const ecdsaSha256 = sequence(oid("1.2.840.10045.4.3.2"));

// Strict programs want every certificate to name its own key and the key that signed it.
const fingerprint = (publicKey) => createHash("sha256").update(publicKey.export({ type: "spki", format: "der" })).digest().subarray(0, 20);
const ownKey = (publicKey) => extension("2.5.29.14", false, octets(fingerprint(publicKey)));
const signedBy = (publicKey) => extension("2.5.29.35", false, sequence(tag(0x80, fingerprint(publicKey))));

const pair = () => generateKeyPairSync("ec", { namedCurve: "P-256" });
const pem = (kind, der) => `-----BEGIN ${kind}-----\n${der.toString("base64").replace(/.{1,64}/g, "$&\n")}-----END ${kind}-----\n`;

function certificate({ subject, issuer, publicKey, signWith, from, until, extensions }) {
  const serial = randomBytes(16);
  serial[0] = (serial[0] & 127) | 64;
  const body = sequence(
    tag(0xa0, number(Buffer.from([2]))),
    number(serial),
    ecdsaSha256,
    name(issuer),
    sequence(time(from), time(until)),
    name(subject),
    publicKey.export({ type: "spki", format: "der" }),
    tag(0xa3, sequence(...extensions)),
  );
  return pem("CERTIFICATE", sequence(body, ecdsaSha256, bits(sign("sha256", body, signWith))));
}

/**
 * Returns {ca, parts: {name: {certificate, key}}} as PEM text.
 * Every part is a server and a client, and is known only by the names it has inside its own network.
 */
export function makeCertificates(parts, { days = 365, now = new Date() } = {}) {
  const from = new Date(now.getTime() - 3600_000);
  const until = new Date(now.getTime() + days * 86_400_000);
  const office = `AERIS on this computer ${randomBytes(4).toString("hex")}`;
  const officeKey = pair();
  const ca = certificate({
    ...{ subject: office, issuer: office, publicKey: officeKey.publicKey, signWith: officeKey.privateKey, from, until },
    extensions: [
      extension("2.5.29.19", true, sequence(yes, number(Buffer.from([0])))), // may sign certificates, but no further offices
      extension("2.5.29.15", true, bits(Buffer.from([0x06]), 1)), // certificates and withdrawal lists only
      ownKey(officeKey.publicKey),
    ],
  });
  const made = {};
  for (const [part, names] of Object.entries(parts)) {
    const key = pair();
    made[part] = {
      certificate: certificate({
        ...{ subject: names[0], issuer: office, publicKey: key.publicKey, signWith: officeKey.privateKey, from, until },
        extensions: [
          extension("2.5.29.19", true, sequence()),
          extension("2.5.29.15", true, bits(Buffer.from([0x80]), 7)), // signatures only
          extension("2.5.29.37", false, sequence(oid("1.3.6.1.5.5.7.3.1"), oid("1.3.6.1.5.5.7.3.2"))),
          ownKey(key.publicKey),
          signedBy(officeKey.publicKey),
          extension("2.5.29.17", false, sequence(...names.map((host) => tag(0x82, Buffer.from(host, "ascii"))))),
        ],
      }),
      key: key.privateKey.export({ type: "pkcs8", format: "pem" }),
    };
  }
  return { ca, parts: made };
}
