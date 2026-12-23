---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: database, backend
look-again: when an organisation has 10,000 batteries
---
# 61. The rules look at the one battery first, and the database keeps where each one stands

**The question.** The database itself decides who may see which row ([decision 6](0006-the-database-separates-organisations.md)). With 1,600 batteries, these rules had become the largest part of the work. How do they get fast without getting weaker?

**We chose:** three things together.

1. In front of every rule stands a short way: is this one battery ours now? Only when it says no, the long way follows, unchanged. The short way opens nothing that the long one would not open. `rules.sql` lets everybody walk both ways and compares.
2. The database keeps for each battery which test is its newest and what came out (`part_standing`). It writes this anew in the same moment as a test, a correction or a result. Nobody else can write there.
3. For a page, the database chooses its way once for each connection and keeps it. For everything that writes, it looks at the numbers first.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| Let the backend check who may see what | Fast and simple | One forgotten line in one question, and an organisation reads the batteries of another one. That is why the rules are in the database |
| Keep answers in the memory of the backend | No question at all | Two servers would soon say two different things, and after a sale the old owner would still see the battery for a while |
| A stronger computer | Nothing to build | It hides the problem until the next customer. The work grew with every battery, for each question |
| One table that says who sees which battery | Even shorter rules | A second truth about rights. When it is wrong, somebody sees too much. When `part_standing` is wrong, a number is old |

**What would change our mind.** Another project that shows row rules and thousands of rows in one question without a second way.

**How we see whether it was right.** `aeris measure`: every page in less than a second, with 1,000 drones and 20 people at once. On this day it was between 0.23 and 0.34 seconds.
