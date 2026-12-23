---
status: in force
date: 2026-12-22
written: 2026-12-23
areas: database, backend, plan
look-again: when the final EU rule about repairers and recyclers is there
---
# 7. Access follows the battery, and the name stays on the test

**The question.** A battery is tested by a shop, sold, and tested again by the buyer. Who may see which test?

**We chose:** whoever owns the battery today sees its whole technical history. Every test keeps the name of the organisation that wrote it, and only that one can correct it. The seller sees its own time.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| Every company sees only what it wrote | No discussion about data | The buyer would get a battery without a past. Then AERIS is worth nothing |
| Everybody sees everything about a battery | Easy to explain | In which drone it flew and what it cost are secrets of the seller |
| The owner decides for every single test | The most control | Nobody does that a hundred times, and a bad test would always be the hidden one |

**What would change our mind.** The final EU rule on what repairers and recyclers may see, and what workshops say when they use it.

**How we see whether it was right.** Part 6 of [rules.sql](../../backend/src/test/db/rules.sql) sells a battery and looks from all sides. The table in [docs/access.md](../../docs/access.md) is two pages long and can be read by a customer.
