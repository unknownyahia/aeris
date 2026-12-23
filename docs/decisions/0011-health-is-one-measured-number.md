---
status: in force
date: 2026-12-22
written: 2026-12-23
areas: backend, plan
look-again: when an estimate comes within three points of the bench
---
# 11. Health is one measured number, with how sure it is

**The question.** What does "82% health" mean?

**We chose:** measured capacity divided by the capacity when new. Nothing else goes in, and the uncertainty of the measurement comes out with it. Anybody can check it with a calculator. When something is missing, AERIS says what, and gives no number.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| One score from many values: age, cycles, resistance, temperature | Feels complete | Nobody knows how much each of them should count. The prototype had such formulas, with invented numbers |
| The number that the battery itself shows | No test needed | Every maker calculates it in a secret way, and it can be wrong by a lot. AERIS can keep it as "stated by the battery" |
| A model that learns from data | Could look into the future | There is no data yet. When it comes, it has to beat this simple number |

**What would change our mind.** When an estimate comes within three points of a bench test on twenty batteries that it has never seen.

**How we see whether it was right.** [`everyResultOfTheDemoIsWhatTheMethodCalculates`](../../backend/src/test/java/aeris/demo/DemoStoryTest.java). With a real tester it would be: the same battery tested twice agrees within two points.
