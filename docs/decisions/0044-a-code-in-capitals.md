---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: website
look-again: when the EU standard wants another form of the address
---
# 44. The code on a label holds an address in capitals

**The question.** A label sticks on a battery for years, gets dirty, and is scanned in the sun with gloves on. What stands in the square code, how is it drawn, and who reads it?

**We chose:** the address of the page, `HTTPS://AERIS.EXAMPLE/P/` and 26 random characters, all in capitals, in a QR code. Every phone opens it with its own camera, without an app. In capitals a code needs fewer squares, so each one is larger. AERIS takes the strongest protection against damage as long as that costs no more squares. The library `qr` writes the code, and the same one reads it on phones that cannot do it themselves.

We tried it with 300 made-up pictures as phones take them: far away, turned, blurred, dark.

| | Squares on one side | `qr` finds | `zxing-wasm` finds |
| --- | --- | --- | --- |
| Address in small letters | 37 | 161 | 181 |
| **In capitals** | 33 | 180 | 195 |
| In capitals, with a short address | 29 | 188 | 205 |

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| The address in small letters, as everywhere | Nothing special to know | It is harder to scan, as the table shows. The website understands both |
| Only a number, and an app of AERIS that knows it | The smallest code | Without the app it opens nothing. A stranger who finds a battery gets no help |
| Data Matrix, as on circuit boards | Much smaller | The cameras of phones do not open it |
| A chip (NFC) in the sticker | Works when the print is gone | Costs many times more, needs special stickers, and metal under it disturbs. It can come later, with the same address in it |
| The library `jsqr` for reading | Used by many | In a first set of 300 pictures it found 120 and `qr` 165, and it needed a hundred times longer |
| The library `zxing-wasm` for reading | Finds a few more | 414 KB instead of 18, and the browser would have to allow more kinds of programs |

**What would change our mind.** Labels that nobody can read in a real workshop. The EU standard for battery passports, when it wants another form of the address. A short address of its own for AERIS would help too, and that is only a setting.

**How we see whether it was right.** A test paints each label, spoils it and reads it back. In a workshop: how often somebody types the 16 letters instead of scanning.
