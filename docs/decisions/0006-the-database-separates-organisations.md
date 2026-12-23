---
status: in force
date: 2026-12-22
written: 2026-12-23
areas: database, backend
look-again: when a customer asks for a database of its own
---
# 6. The database itself keeps organisations apart

**The question.** Many companies use one AERIS, and none may see the batteries of another. Who makes sure of that?

**We chose:** PostgreSQL, with row level security. The backend signs in as a user without special rights and says at the beginning of every transaction who is asking. A forgotten condition in a question then shows nothing instead of everything.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| A condition in every question | Simple, and every programmer knows it | One forgotten line shows the data of a customer to another one. That happens to good programmers too |
| A database for each customer | The strongest wall | A battery is sold from one customer to another with its history. And a hundred databases need a hundred updates |
| Trust the role in the program | Less work | The program is the part that changes every day |

**What would change our mind.** If a large customer asks for a database of its own, it can have an AERIS of its own.

**How we see whether it was right.** [`SeparationTest`](../../backend/src/test/java/aeris/identity/SeparationTest.java) asks every address with the eyes of somebody else. One gap was found later ([mistake 10](../learning/mistakes.md)): the wall held between companies, and not between fleets inside one.
