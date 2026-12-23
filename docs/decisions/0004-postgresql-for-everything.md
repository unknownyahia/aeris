---
status: in force
date: 2026-12-22
written: 2026-12-23
areas: database, backend, website, deploy
look-again: when a question takes longer than a second although it has its index
---
# 4. PostgreSQL keeps everything

**The question.** Records, sessions of people, locks for the nightly jobs, messages that wait: does each of them get the program that is famous for it?

**We chose:** one PostgreSQL. It does all of this well enough for the first thousand drones, and there is one backup, one place to look, and one thing to learn.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| Redis for sessions and limits | Faster | A session is asked for once per page. Nobody would notice the difference, and a second store would need its own backup and its own password |
| Kafka or another queue for messages | Made for millions of messages | AERIS sends a few hundred a minute at most. A table inside the same transaction cannot lose one |
| A special database for flight data | Smaller and faster for long rows of values | Nobody sends flight data yet. First measure, then choose |

**What would change our mind.** When flight data of real drones fills more than a few gigabytes a month, or when a question takes longer than a second although it has its index.

**How we see whether it was right.** The time of the pages, in [the numbers](../learning/numbers.md).
