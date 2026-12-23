---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: backend, database, website
look-again: when people ask for to-dos of their own
---
# 38. To-dos come and go by themselves

**The question.** What stands in the work queue, and who takes it off again?

**We chose:** a to-do is there as long as its reason is there. One list of rules (`Needs.java`) says for each battery what it needs today. AERIS compares that with the open to-dos right after a test, a correction or a decision, and once an hour for everything, then adds what is missing and closes what is done. A person can give a to-do to somebody, or put it aside with a reason. It then stays away until there is a new reason.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| People tick off what they have done | Everybody knows it | A tick says that somebody pressed it. The next test says that it was done |
| Write a to-do at the moment when something happens, and close it when something else happens | Little work for the computer | Every new way to do something needs a line that nobody may forget. One was forgotten in our own first design: what another organisation does to a battery |
| No table at all, work the list out each time | Nothing can be out of date | Then nobody can give one to a colleague or put one aside |
| Let people write their own to-dos | A list for everything | Other programs do that well. The queue is good because everything in it matters |

**What would change our mind.** Customers who write their own list next to ours for the same batteries.

**How we see whether it was right.** How many to-dos people put aside. If it is more than one in five, the rules ask for things that nobody needs.
