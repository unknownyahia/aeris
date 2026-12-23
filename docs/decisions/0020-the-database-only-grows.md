---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: database, tools, deploy
look-again: never
---
# 20. A new version only adds to the database

**The question.** A new version is bad. How do we get back without losing what people entered in the meantime?

**We chose:** the old program runs on the new database. That works because a new version only adds. Something goes away one version after the last program that used it.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| For every change also write the way back | Looks tidy | The way back deletes the new column with everything that is in it, and nobody tests it until the bad day |
| Go back with the backup of last night | Simple | The work of a whole day would be gone |
| Never go back, always repair forwards | No rules to follow | Then a broken evening has to wait until somebody has found and repaired the mistake |

**What would change our mind.** Nothing so far. It costs one more version when something is renamed.

**How we see whether it was right.** The drill before every version: [`The old version comes back, and every record is there, also the new ones`](../../tools/lib/drill.mjs). It found three mistakes so far.
