---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: plan, backend, website, database, deploy
look-again: never
---
# 63. There is one way for everything, and what is old goes

**The question.** Next to the new parts stood what was left of the prototype: a second API with pages of its own, a simulated drone, and another program that carried its messages. Everything worked. What becomes of it?

**We chose:** it goes, all of it, with its tables. The simulated drone comes back as a part of AERIS itself, and it flies in the browser ([decision 67](0067-the-drone-in-space-grows-out-of-the-drawing.md)). This takes the place of [decision 34](0034-the-simulator-stays-as-a-demo.md).

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| Keep it, and mark it as old | Nothing gets lost | Every rule has to hold twice: who may see what, what a record is, how a page looks. Half of the time went into code that nobody should use |
| Keep only the simulated drone, as it was | It worked, and it was a lot of work | Whoever wants to see it needs another large program. No test here could run it, and what nobody can test does not belong into a repository that says "everything is tested" |
| Keep the way in for messages of real drones | One day it may be needed | There is no real drone here. A door that nobody uses is one more door to guard |

**What would change our mind.** Nothing. A real drone that wants to talk to AERIS gets a door of its own then, with what we know by that time.

**How we see whether it was right.** One program, many tables and hundreds of files less, and AERIS can do more than before. The self-test still passes: [`A swap from the phone is stored once, never writes over somebody else, and never goes out under another name`](../../tools/lib/start-check.mjs) and all its other steps.
