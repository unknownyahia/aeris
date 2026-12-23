---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: backend
look-again: never
---
# 26. Every value comes through one door

**The question.** People type values, testers send them, files bring them, flights end. Who checks them?

**We chose:** one place in the backend. It checks device, certificate, time, unit and range, names every mistake at once, and alone decides whether a value counts as measured, stated or simulated.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| Each way checks for itself | Every way can be built alone | Five ways, five sets of rules, and the weakest one decides what the history is worth |
| The database checks alone | Nobody gets around it | It can refuse, but it cannot say in plain words what is wrong |

**What would change our mind.** Nothing so far.

**How we see whether it was right.** [`EvidenceCheckTest`](../../backend/src/test/java/aeris/evidence/domain/EvidenceCheckTest.java). Whoever adds a new way has to use this door, because no other program part may write a test.
