---
status: in force
date: 2026-12-22
written: 2026-12-23
areas: database, backend
look-again: never
---
# 8. A test belongs to the battery and not to a drone

**The question.** In the prototype, every measurement came from a drone. Where does the test of a battery on a table belong?

**We chose:** to the battery. AERIS works out by itself in which drone it was at that moment, if any, and keeps that fact with the test.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| To the drone, as before | Nothing changes | A repair shop has batteries and no drones |
| To both, whichever is there | Fits every case | Every question about a battery would have to look in two places, and sooner or later one is forgotten |

**What would change our mind.** Nothing. It is how workshops work.

**How we see whether it was right.** [`aTestStaysTheSameWhateverHappensToTheBatteryLater`](../../backend/src/test/java/aeris/evidence/EvidenceApiTest.java)
