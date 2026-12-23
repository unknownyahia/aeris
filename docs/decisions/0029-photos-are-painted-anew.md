---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: backend
look-again: when a photo has to be a proof in court
---
# 29. Every photo is painted anew

**The question.** Phones write the place, the time and the camera into a photo. Customers do not want to tell where they fly. How do we remove that?

**We chose:** AERIS reads the picture, turns it upright and writes a new one. What is not a picture does not come along, also nothing that somebody hid in it.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| Only cut out the known fields | The picture itself stays untouched, bit by bit | There are many fields in many places, and new ones every year. One forgotten field is enough |
| Keep the original, and show a clean copy | The original could be a proof one day | Then the place lies in our store, in every backup, and one mistake away from the page |
| Tell people about it, and change nothing | No work | Nobody reads that |

**What would change our mind.** If a photo has to serve as a proof in court, the original could be kept encrypted, for the owner alone.

**How we see whether it was right.** [`placeAndCameraAreGone`](../../backend/src/test/java/aeris/evidence/internal/PhotosTest.java), and the self-test sends a photo with a place in it.
