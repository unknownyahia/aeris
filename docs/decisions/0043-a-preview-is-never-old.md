---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: backend, database
look-again: when a page of the preview takes longer than two seconds
---
# 43. A preview is worked out anew each time, and not stored

**The question.** Before a file is added, somebody looks through its rows: new, known, refused. Between two looks, a colleague registers a battery or types one of the tests. Where do the rows of the preview live?

**We chose:** nowhere. AERIS keeps the file and what the person said about it, and works out the rows each time somebody looks. So a preview is always true, and a battery that was just registered turns its row green without another step. After the tests are added, what became of each row does not change any more: the tests point to their row, and the reason of every refused row is stored.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| Store every row of the preview | Each page of it opens at once | It would be old after the first change by anybody. Then it has to be worked out again anyway, and there are two places for one truth |
| Keep the rows in the browser | No work for the server | A manager could not open the preview of a technician and register the unknown batteries. That is the step that needs two people |

**What would change our mind.** When looking at a page of a large file takes longer than two seconds. With 10,000 rows it is one second today.

**How we see whether it was right.** `LargeFleetTest` measures one page of a file with 10,000 rows.
