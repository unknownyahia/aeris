---
status: in force
date: 2026-12-23
written: 2026-12-23
areas: backend, deploy, database
look-again: when AERIS runs on more than one server
---
# 31. Photos and reports lie in a folder

**The question.** Where does a photo of 4 MB go?

**We chose:** into a folder, with a random number as its name. The database keeps the name, the size and the fingerprint, and the fingerprint is part of the sealed test.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| Into the database | One backup, one set of rules | A few thousand photos make the database twenty times larger, and every backup and every update slower |
| Into the storage of a cloud (S3) | Grows without end | There is no server yet. The code has one place where it can be added |

**What would change our mind.** With the first server, because a folder belongs to one computer.

**How we see whether it was right.** Every night one thirtieth of the files is compared with its fingerprint: [`aFileThatWasChangedOutsideIsNotShownAndTheNightFindsIt`](../../backend/src/test/java/aeris/evidence/FileApiTest.java).
