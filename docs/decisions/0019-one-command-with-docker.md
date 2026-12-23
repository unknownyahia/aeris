---
status: in force
date: 2026-12-22
written: 2026-12-23
areas: deploy, tools
look-again: when AERIS runs on more than one server
---
# 19. One command starts everything, with Docker

**The question.** AERIS consists of six programs. How do they get onto a computer?

**We chose:** Docker Compose, behind one command: `./aeris start`. Every program has a fixed version, no special rights, and only its own passwords.

**What else was possible**

| Option | What speaks for it | Why not |
| --- | --- | --- |
| Install each program by hand | No Docker needed | Six programs, six ways to go wrong, and never twice the same result |
| Kubernetes | Made for many servers | AERIS runs on one. It would need more care than AERIS itself |
| Only as a service in the cloud | Nothing to install | Nobody could try it without us, and there is no server yet |

**What would change our mind.** When AERIS runs for more than a few customers on more than one server.

**How we see whether it was right.** The time from nothing to the first page, in [the numbers](../learning/numbers.md).
