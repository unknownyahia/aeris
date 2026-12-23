---
status: in force
date: 2026-12-22
written: 2026-12-23
areas: backend
look-again: when one part needs ten times more computers than the others
---
# 3. One backend program, with walls inside

**The question.** The backend does very different things: people, parts, tests, health, passports. Is that one program or many?

**We chose:** one program with modules, and a test that keeps them apart. A module uses only the front door of another one, and there are no circles.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| Many small programs (microservices) | Each could grow and be repaired alone | One change of a battery would travel through four programs. For a small team that is more work, more that can break, and no gain |
| One program without walls | The least work today | Two pairs of modules used each other in a circle already. In a year nobody could change anything alone |

**What would change our mind.** When one part needs ten times more computers than the others, or when two teams wait for each other every week. The walls then show where to cut.

**How we see whether it was right.** [`ModuleWallsTest`](../../backend/src/test/java/aeris/ModuleWallsTest.java) reads the table of docs/how-it-works.md. The list of old exceptions may only get shorter.
