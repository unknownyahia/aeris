// Makes the list of passwords that the sign-in service refuses. It runs while the image is built.
//
// stolen.txt.gz: the 45,000 passwords with 12 letters or more among the million that were stolen most often elsewhere.
// Whoever attacks an account tries these first. Source: SecLists (MIT, github.com/danielmiessler/SecLists), file
// xato-net-10-million-passwords-1000000.txt. Lines with an e-mail address are left out.
//
// The second part are words that belong to AERIS, in every way that people would put them together.
import fs from "node:fs";
import zlib from "node:zlib";

const words = ["aeris", "battery", "batteries", "drone", "drones", "passport", "flight", "qatar", "doha", "password", "welcome", "workshop"];
const between = ["", " ", "-", "_", "."];
const ends = ["", "1", "12", "123", "1234", "12345", "123456", "1234567", "12345678", "123456789", "1!", "123!", "!"];
for (let year = 2020; year <= 2035; year++) ends.push(`${year}`, `${year}!`);

export function ownWords() {
  const all = new Set();
  for (const first of words)
    for (const second of ["", ...words])
      for (const sign of between)
        for (const end of ends) {
          const word = [first, second, end].filter(Boolean).join(sign);
          if (word.length >= 12) all.add(word);
        }
  return [...all];
}
if (process.argv[2]) {
  const stolen = zlib.gunzipSync(fs.readFileSync(new URL("./stolen.txt.gz", import.meta.url))).toString();
  fs.writeFileSync(process.argv[2], `${stolen}${ownWords().join("\n")}\n`);
}
