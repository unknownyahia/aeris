// Two files that the self-test sends to AERIS. Both are made in memory and never written to the disk, so the virus
// scanner of this computer has nothing to complain about.
import { deflateSync } from "node:zlib";

/** The same photo, but with a place in it, like the photos of a phone. */
export function withPlace(jpeg, place) {
  // One entry, "ImageDescription", in the notes that a camera writes.
  const words = Buffer.from(`${place}\0`, "latin1");
  const notes = Buffer.alloc(26);
  notes.write("II*\0", 0, "latin1");
  notes.writeUInt32LE(8, 4);
  notes.writeUInt16LE(1, 8);
  notes.writeUInt16LE(0x010e, 10);
  notes.writeUInt16LE(2, 12);
  notes.writeUInt32LE(words.length, 14);
  notes.writeUInt32LE(notes.length, 18);
  const body = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), notes, words]);
  const head = Buffer.from([0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), head, body, jpeg.subarray(2)]);
}

/** A PDF that hides the harmless test virus that every scanner knows (EICAR), packed, as a real one would be. */
export function testVirus() {
  const virus = ["X5O!P%@AP[4\\PZX54(P^)7CC)7}$", "EICAR-STANDARD-", "ANTIVIRUS-TEST-FILE!$H+H*"].join("");
  const packed = deflateSync(Buffer.from(virus, "latin1"));
  const parts = [
    "<</Type/Catalog/Pages 2 0 R/Names<</EmbeddedFiles<</Names[(a.com) 4 0 R]>>>>>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>",
    "<</Type/Filespec/F(a.com)/EF<</F 5 0 R>>>>",
    Buffer.concat([Buffer.from(`<</Type/EmbeddedFile/Filter/FlateDecode/Length ${packed.length}>>stream\n`), packed, Buffer.from("\nendstream")]),
  ];
  let pdf = Buffer.from("%PDF-1.7\n");
  const places = parts.map((part, i) => {
    const at = pdf.length;
    pdf = Buffer.concat([pdf, Buffer.from(`${i + 1} 0 obj\n`), Buffer.from(part), Buffer.from("\nendobj\n")]);
    return `${String(at).padStart(10, "0")} 00000 n \n`;
  });
  const table = `xref\n0 ${parts.length + 1}\n0000000000 65535 f \n${places.join("")}trailer<</Size ${parts.length + 1}/Root 1 0 R>>\nstartxref\n${pdf.length}\n%%EOF\n`;
  return Buffer.concat([pdf, Buffer.from(table)]);
}
