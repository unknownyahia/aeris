---
status: in force
date: 2026-12-22
written: 2026-12-23
areas: backend, website, tools
look-again: on 2027-06-01
---
# 16. The API is written down first, in one file

**The question.** The website and the backend talk about 77 addresses. Who says what they look like?

**We chose:** one file, `docs/api/openapi.yaml`, written before the code. The website gets its types from it, and every test of the backend compares each answer with it.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| The code says it, and a program writes the description | Never two truths | The description then changes by accident, whenever somebody renames a field |
| GraphQL | The page asks for exactly what it needs | Every question can become slow or show too much, and devices speak plain HTTP |
| Only talk about it | Fast for one person | The two sides drift apart within a week |

**What would change our mind.** If the file grows so large that nobody finds anything in it. It is made from a short script already.

**How we see whether it was right.** Every backend test fails when an answer differs from the file ([`Contract`](../../backend/src/test/java/aeris/testing/Contract.java)).
