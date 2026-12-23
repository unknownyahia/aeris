---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: backend, database, website
look-again: when people stop correcting because it shows
---
# 10. A correction stands next to the mistake

**The question.** Somebody types 3.37 instead of 33.7. What happens to the wrong number?

**We chose:** it stays, crossed out, with the right one next to it, the reason, the name and the day. The health is calculated again at once.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| Change the number, and note it in a list | People expect it, the page stays short | The buyer does not see that something was changed, and that is exactly what a buyer wants to know |
| Nobody can correct anything | The strongest promise | Then people write their corrections into remarks, and the wrong number counts for ever |
| Delete and type again | The least work | The history would have a hole that nobody can explain |

**What would change our mind.** If people are ashamed of crossed-out values and stop correcting, the page can show them smaller. The record stays.

**How we see whether it was right.** [`theRightValueCountsAndTheWrongOneStays`](../../backend/src/test/java/aeris/evidence/CorrectionApiTest.java). Later: how many tests are corrected, and how soon.
