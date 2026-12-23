---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: backend, database, website
look-again: when somebody wants the history of another kind of part
---
# 54. A kind of drone is two numbers: how many batteries, how many motors

**The question.** Before AERIS can say what is in a drone, it has to know what belongs into it. How does a customer say that?

**We chose:** once for each kind of drone, with two numbers. AERIS makes a place for each battery and each motor, draws the drone from above, and every drone of this kind has these places. Motors may be zero. A place can be added later, and one that was used never goes away, because the history speaks of it.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| A tree of parts, as aircraft makers keep it | Everything has its place, also a screw | Nobody in a workshop fills in such a tree before the first battery. AERIS is about batteries first ([decision 1](0001-batteries-first.md)) |
| Places with names that somebody types | Fits every drone | Ten people write "Battery left", "Akku L" and "BAT1" for the same place, and nothing can be compared |
| Every drone has one battery | Nothing to ask | Large drones carry two or more, and the second one would be nowhere |

**What would change our mind.** Customers who want the history of propellers, cameras or tanks. The table for places holds other kinds of parts already, so only the form would grow.

**How we see whether it was right.** A new customer enters the first kind of drone without asking what a place is.
