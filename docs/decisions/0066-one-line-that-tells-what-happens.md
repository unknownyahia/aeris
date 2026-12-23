---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: backend, website
look-again: when more than one backend runs at the same time
---
# 66. One line tells what happens, and the page asks for the rest

**The question.** Two people look at the same drone, and one of them swaps its battery. How does the other page find out?

**We chose:** server-sent events: an ordinary answer that does not end. For a flight, the news itself comes over the line. For everything else it says only "something has changed", and the page asks again in the way it always does.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| WebSockets | Both sides can speak | The browser already has a way to speak: the forms and the orders, with all their checks. A second one would need the same checks once more |
| Ask again every few seconds | Nothing new | Either it is slow, or everybody asks all the time for nothing |
| Send the new drone over the line | One question less | Then the rules about who may see what would have to hold in two places. The line knows less than the page on purpose |

**What would change our mind.** The line lives inside one backend. When there are two, the database has to tell the other one (`LISTEN` and `NOTIFY`).

**How we see whether it was right.** [`aSwapAndATestOfSomebodyElseAreTold`](../../backend/src/test/java/aeris/views/LiveApiTest.java), and the self-test flies a drone and measures that somebody else hears of it within a second: [`A simulated drone flies, somebody else sees it at the same moment, and its battery remembers it`](../../tools/lib/start-check.mjs).
