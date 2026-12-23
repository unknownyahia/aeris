---
status: in force
date: 2026-12-24
written: 2026-12-24
areas: database, backend, website
look-again: when somebody has to prove to an outsider who had which right
---
# 73. The organisation keeps its past too

**The question.** Batteries and drones keep every change, with a seal. The organisation around them did not: a new name of a fleet, a new certificate of a test device or other fleets for a technician wrote over what was there before. "Who could see this battery in March?" had no answer. How do these things keep their past, without a history of its own for each of them?

**We chose:** two ways. What lasts for a while becomes a new row: another role or other fleets end the old membership, and the new one follows it. What is only a value goes through one trigger into one table, `setting_change`: who, when, which value, before and after. One page tells both in sentences, together with what the other tables knew already. And the rights of the program name every single value that it may change. A check compares them with a list that says for each one who keeps its past, so a new right fails until somebody has thought about it.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| A history table for each thing, like the one of a drone | Fits each thing exactly, and can carry a seal | Six more tables with their triggers and rules, for values that change twice a year |
| The program writes the old value down | No trigger, and easy to read in Java | Whoever writes the next service forgets it once. That is how these gaps came about |
| [pgAudit](https://github.com/pgaudit/pgaudit), which logs every statement | Complete, and made by people who know more about it | It writes into the log of the server. No customer reads that, and it does not know which person was asking |
| Rows with a period of time, as in SQL:2011 | The database itself answers "how was it in March?" | PostgreSQL 17 does not have them, and every question would have to say which time it means |
| Seals on these changes, too | The same proof as for a battery | A buyer checks the seals of a battery. Nobody outside checks the settings of an organisation |

**What would change our mind.** An outsider who needs a proof of who had which right. Then these lines get seals.

**How we see whether it was right.** [`nothing that the program may change forgets what was there before`](../../backend/src/test/db/rules.sql) fails for each right without a keeper, and [`anOrganisationKeepsItsPastToo`](../../backend/src/test/java/aeris/views/HistoryApiTest.java) reads the page sentence by sentence.
