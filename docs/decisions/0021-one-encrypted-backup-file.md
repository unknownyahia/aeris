---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: tools, deploy
look-again: when more than one customer works in one AERIS
---
# 21. One encrypted file is the backup

**The question.** What does an owner need when the computer is gone?

**We chose:** one file with everything: both databases, the photos, the settings and the keys, encrypted with a key that fits on a piece of paper. The format is simple: pieces of a megabyte, each sealed, in order.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| Copy every change at once (point in time) | Loses seconds instead of a day | It needs a second computer that is always on. It comes with the server |
| A finished backup program, such as restic | Proven by many people | One more program and one more password to install before the first backup exists, and it does not know about the accounts and the settings |
| A copy of the folder of the database | One command | While the database runs, such a copy can be broken, and nobody sees it |

**What would change our mind.** As soon as more than one customer works in one AERIS, losing a day is too much.

**How we see whether it was right.** `./aeris restore --check` loads the backup into a second AERIS and compares every record and every photo.
