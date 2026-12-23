---
status: in force
date: 2026-12-22
written: 2026-12-23
areas: database
look-again: never
---
# 5. The database begins clean, without its detours

**The question.** The database of the prototype had grown step by step. AERIS needs organisations, tests on loose batteries, corrections and files. Go on step by step, or begin again?

**We chose:** one new beginning that holds all proven rules. A program compared both, table by table. The same was done once more right before version 1.0.0, so that the first public version shows no detours.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| More steps on top | Usual, and safe when somebody has data in it | Nobody had any. Everybody who reads the database would have to read the detours first |
| Let the program make the tables | No file to write | Then the rules stand only in the program, and any other program can break them |

**What would change our mind.** Nothing. Since version 1.0.0 the database only grows, step by step ([decision 20](0020-the-database-only-grows.md)).

**How we see whether it was right.** All rules are still there: [rules.sql](../../backend/src/test/db/rules.sql) tries to break them in more than 200 ways.
