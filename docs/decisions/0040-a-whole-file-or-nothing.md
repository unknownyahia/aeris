---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: backend, database, website
look-again: when a file has more than 10,000 rows
---
# 40. A file goes in as a whole or not at all, and the person waits for it

**The question.** Somebody loads a file with ten thousand tests. That takes half a minute on a small computer. What happens in that time, and what is there when it goes wrong in the middle?

**We chose:** one request and one transaction. All new rows of the preview are checked once more and stored together, and then the person sees "10,000 tests added". When anything goes wrong, nothing is there, and the same press of the button does it again. A file has at most 10,000 rows, so that the wait has an end. These two steps, adding and taking back, get 90 seconds in the database instead of 30.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| A job in the background with a bar that fills | Any size works, and the page is free at once | It needs a table of jobs, a worker, states like "stopped at row 4,812", and a page for them. A workshop loads a file of fifty rows, which takes a second |
| Store in portions of 500 rows | Each step is short | After a failure, somebody has to find out which part is there. Taking back a half file is worse than loading a whole one again |
| Let the browser send row after row | Nothing new in the backend | It stops when somebody closes the page, and ten thousand requests take a quarter of an hour |

**What would change our mind.** Real files with more than 10,000 rows, or a server where many customers load at the same time and wait for each other.

**How we see whether it was right.** `LargeFleetTest` loads 10,000 tests of 1,500 batteries and of 25, and fails when a step takes longer than 30 seconds. On 23 December 2026: 14 seconds to add them, 29 seconds in the real system on two processor cores.
