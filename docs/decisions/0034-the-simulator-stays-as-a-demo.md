---
status: replaced by 63
date: 2026-12-22
written: 2026-12-23
areas: plan, backend, website
look-again: never
---
# 34. The simulated drone stays, as a demo

**The question.** The prototype has a simulated drone. Does AERIS need one?

**We chose:** as a demo and for training. Everything that comes from it is marked as simulated, in the database and on every page, and never counts for a real battery.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| Throw it away | Less code, no danger of mixing | Nobody can see AERIS at work without a battery and a tester. The demo is how people understand it in a minute |
| Keep it in the centre | It is impressive | It answers a question that no customer has asked |

**What would change our mind.** If nobody opens it.

**How we see whether it was right.** `SIMULATED` is decided by one place in the program ([decision 26](0026-one-door-for-every-value.md)), and [`a simulated value says so`](../../website/tests/ui.test.mjs).
