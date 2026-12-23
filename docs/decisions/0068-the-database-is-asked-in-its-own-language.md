---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: backend, database
look-again: never
---
# 68. The database is asked in its own language

**The question.** Most Java programs put a layer between themselves and the database (JPA with Hibernate): each table is a class, and the layer writes the questions. The first parts of AERIS had it too, and the newer ones ask in SQL. Which one stays?

**We chose:** SQL, written by hand, through the small `JdbcClient` of Spring.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| JPA for everything | Less to write for simple tables, and everybody knows it | Our records are never changed, only added, so its best trick does nothing here. The interesting questions (who may see this, what does each battery stand at) are SQL anyway, and one has to know both |
| Both side by side | Nothing to change | Two ways into the database, and one of them keeps old copies in its memory |
| A tool that checks SQL while building (jOOQ) | A wrong column is found before the test | One more step in the build. Every question of ours runs in a test against a real PostgreSQL, which finds the same mistake a minute later |

**What would change our mind.** Nothing that we can see.

**How we see whether it was right.** A page of two batteries and one of two hundred ask the same number of questions, and a test counts them: [`everyPageOfALargeFleetIsFast`](../../backend/src/test/java/aeris/demo/LargeFleetTest.java). With a layer that asks by itself, nobody can promise that.
