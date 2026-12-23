---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: tools, database, plan
look-again: never
---
# 69. A new first number leaves the old versions behind

**The question.** Every version can go back to the one before, because a version only adds to the database ([decision 20](0020-the-database-only-grows.md)). But one day, tables have to go that the program before cannot live without. What becomes of the promise then?

**We chose:** it holds inside a first number: 1.4 can go back to 1.3. A new first number may take something away, and then there is no way back. The file that takes it away says so in its first line, and `aeris release` refuses to give such a version a number like 0.2.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| Keep the empty tables for good | The promise stays whole | Whoever reads the database would ask for years what they are for |
| Remove them without a word | Nobody uses the version before any more | A promise that is broken quietly is worth nothing the next time |
| A program that builds the old tables again when somebody goes back | The promise stays whole, and the tables are gone | A lot of work for a way that nobody will go |

**What would change our mind.** Nothing. This is what the first number is for ([semver.org](https://semver.org)).

**How we see whether it was right.** [`A version with a new first number may leave the old one behind, when a file says so`](../../tools/test/versions.test.mjs). What people have entered goes along in any case.
